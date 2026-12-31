<?php
declare(strict_types=1);
// PHP 8.1+, PDO MySQL, HTTPS. All user records and credentials stay server-side.
date_default_timezone_set('Asia/Kolkata');
final class HttpError extends RuntimeException {
    public function __construct(public int $status, string $message) { parent::__construct($message); }
}
function fail(int $s, string $m): never { throw new HttpError($s,$m); }
function output(array $d,int $s=200): never {
    http_response_code($s); header('Content-Type: application/json; charset=utf-8');
    echo json_encode($d,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR); exit;
}
function esc(string $s): string { return htmlspecialchars($s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8'); }
function go(string $p): never { header('Location: '.$p,true,303); exit; }
function uid(): string { return bin2hex(random_bytes(16)); }
function txt(mixed $v,int $max,bool $required=false): string {
    if ($v===null) $v=''; if (!is_string($v)) fail(400,'Invalid text field.');
    $v=trim($v); $len=function_exists('mb_strlen')?mb_strlen($v,'UTF-8'):strlen($v);
    if (($required && $v==='') || $len>$max || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/',$v)) fail(400,'Complete the required fields and respect their length limits.');
    return $v;
}
function day(mixed $v): string {
    $v=txt($v,10,true); $d=DateTimeImmutable::createFromFormat('!Y-m-d',$v);
    if (!$d || $d->format('Y-m-d')!==$v) fail(400,'Use a valid date.');
    return $v;
}
function paise(mixed $v): int {
    if ((!is_int($v)&&!is_float($v)&&!is_string($v)) || !preg_match('/^\d{1,7}(?:\.\d{1,2})?$/D',(string)$v)) fail(400,'Enter a valid amount with up to two decimals.');
    [$a,$b]=array_pad(explode('.',(string)$v,2),2,''); $n=(int)$a*100+(int)str_pad($b,2,'0');
    if ($n<1||$n>100000000) fail(400,'Amount is outside the allowed range.'); return $n;
}
function lid(mixed $v): string { $v=strtoupper(txt($v,28,true)); if(!preg_match('/^[A-Z0-9][A-Z0-9_-]{2,27}$/D',$v)) fail(400,'Login ID requires 3–28 letters, numbers, hyphens or underscores.'); return $v; }
function email(mixed $v): ?string { $v=strtolower(txt($v,200)); if($v!==''&&!filter_var($v,FILTER_VALIDATE_EMAIL)) fail(400,'Enter a valid email.'); return $v===''?null:$v; }
function passwordValue(mixed $v): string { if(!is_string($v)||strlen($v)<12||strlen($v)>72||str_contains($v,"\0")) fail(400,'Use a password of 12–72 bytes.'); return $v; }
function q(PDO $db,string $sql,array $a=[]): PDOStatement { $s=$db->prepare($sql); $s->execute($a); return $s; }
function one(PDO $db,string $sql,array $a=[]): ?array { $v=q($db,$sql,$a)->fetch();return $v===false?null:$v; }
function many(PDO $db,string $sql,array $a=[]): array { $rs=q($db,$sql,$a)->fetchAll(); foreach($rs as &$r)foreach(['active','amount_paise','paid_paise','consent'] as $k)if(isset($r[$k]))$r[$k]=(int)$r[$k];unset($r);return $rs; }
function existsRow(PDO $db,string $table,mixed $id): string {
    $id=txt($id,32,true); if(!in_array($table,['pf_members','pf_batches','pf_charges'],true))fail(500,'Invalid lookup.');
    if(!one($db,"SELECT id FROM ".$table." WHERE id=?",[$id]))fail(404,'Record not found.');return $id;
}
function tx(PDO $db,callable $fn): mixed { $db->beginTransaction();try{$v=$fn();$db->commit();return $v;}catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;} }
function csrf(): string { return $_SESSION['csrf'] ??= bin2hex(random_bytes(32)); }
function csrfCheck(mixed $token): void { if(!is_string($token)||!hash_equals(csrf(),$token))fail(403,'Session security check failed. Refresh and retry.'); }
function originCheck(array $cfg): void { if(!hash_equals($cfg['origin'],$_SERVER['HTTP_ORIGIN']??''))fail(403,'Request origin rejected. Open the canonical website.'); }
function jsonBody(array $cfg,bool $authenticated=true): array {
    if($_SERVER['REQUEST_METHOD']!=='POST')fail(405,'Method not allowed.');
    originCheck($cfg);
    if($authenticated)csrfCheck($_SERVER['HTTP_X_CSRF_TOKEN']??'');
    if(strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json')fail(415,'JSON is required.');
    if((int)($_SERVER['CONTENT_LENGTH']??0)>24000)fail(413,'Request too large.');
    $raw=file_get_contents('php://input',false,null,0,24001);
    if($raw===false||strlen($raw)>24000)fail(413,'Request too large.');
    try {$d=json_decode($raw,true,32,JSON_THROW_ON_ERROR);}catch(JsonException){fail(400,'Invalid JSON.');}
    if(!is_array($d)||array_is_list($d))fail(400,'Invalid request.');return $d;
}
function rate(PDO $db,array $cfg,string $scope,string $identity,int $limit,int $seconds):void {
    $bucket=hash_hmac('sha256',$scope.'|'.$identity,$cfg['rate_key']); $now=time();
    $hits=tx($db,function()use($db,$bucket,$now,$seconds){
        q($db,'INSERT INTO pf_rate_limits(bucket,hits,expires_at) VALUES(?,0,?) ON DUPLICATE KEY UPDATE bucket=bucket',[$bucket,$now+$seconds]);
        $r=one($db,'SELECT hits,expires_at FROM pf_rate_limits WHERE bucket=? FOR UPDATE',[$bucket]);
        $n=(int)$r['expires_at']<=$now?1:(int)$r['hits']+1;
        $expires=(int)$r['expires_at']<=$now?$now+$seconds:(int)$r['expires_at'];
        q($db,'UPDATE pf_rate_limits SET hits=?,expires_at=? WHERE bucket=?',[$n,$expires,$bucket]);return $n;
    });
    if(random_int(1,100)===1)q($db,'DELETE FROM pf_rate_limits WHERE expires_at<?',[$now]);
    if($hits>$limit){header('Retry-After: '.$seconds);fail(429,'Too many attempts. Please try again later.');}
}
function sessionUser(PDO $db,string $role): ?array {
    if(($_SESSION['role']??'')!==$role||!is_string($_SESSION['id']??null)||time()-(int)($_SESSION['last']??0)>1800||time()-(int)($_SESSION['started']??0)>43200)return null;
    $sql=$role==='admin'?'SELECT id,auth_version FROM pf_admins WHERE id=?':'SELECT id,auth_version FROM pf_members WHERE id=? AND active=1 AND password_hash IS NOT NULL';
    $u=one($db,$sql,[$_SESSION['id']]);
    if(!$u||(int)$u['auth_version']!==(int)($_SESSION['version']??0))return null;
    $_SESSION['last']=time();return $u;
}
function requireRole(PDO $db,string $role): array { $u=sessionUser($db,$role);if(!$u)fail(401,'Sign in to continue.');return $u; }
function startLogin(string $role,array $u): void {
    session_regenerate_id(true);
    $_SESSION=['role'=>$role,'id'=>$u['id'],'version'=>(int)$u['auth_version'],'last'=>time(),'started'=>time(),'csrf'=>bin2hex(random_bytes(32))];
}
function loginForm(string $role,string $error=''): never {
    $setup=$role==='setup';$title=$setup?'Create administrator':($role==='admin'?'Admin Login':'Member Login');
    $action=$setup?'/setup':('/'.$role);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'.esc($title).' | Palwal Fitness</title><link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="/css/admin.css"><link rel="stylesheet" href="/css/login.css"></head><body><main class="login-page"><section class="login-card"><a class="brand" href="/"><span class="brand-mark"><img src="/assets/favicon.svg" width="48" height="48" alt=""></span><span>PALWAL FITNESS<small>GYM MANAGEMENT</small></span></a><h1>'.esc($title).'</h1>';
    if($error!=='')echo '<p class="form-error" role="alert">'.esc($error).'</p>';
    echo '<form method="post" action="'.esc($action).'"><input type="hidden" name="csrf" value="'.esc(csrf()).'">';
    if($setup)echo '<label for="setup-key">Private setup key</label><input id="setup-key" name="setup_key" type="password" maxlength="64" required autocomplete="off">';
    echo '<label for="username">'.($role==='member'?'Member Login ID':'Username').'</label><input id="username" name="username" maxlength="80" required autocomplete="username"><label for="password">Password</label><input id="password" name="password" type="password" maxlength="72" required autocomplete="'.($setup?'new-password':'current-password').'">'.($setup?'<p>Use a strong unique password of at least 12 characters.</p>':'').'<button class="button" type="submit">'.($setup?'Create administrator':'Sign in').'</button></form><a class="back-home" href="/">Back to website</a></section></main></body></html>'; exit;
}
function template(string $private,string $name): never {
    header('Content-Type: text/html; charset=utf-8');
    $html=file_get_contents($private.'/templates/'.$name.'.html');
    if($html===false)fail(500,'Page unavailable.');
    echo str_replace('__PF_CSRF__',esc(csrf()),$html);exit;
}
function processLogin(PDO $db,array $cfg,string $role): never {
    if($_SERVER['REQUEST_METHOD']==='GET')loginForm($role);
    if($_SERVER['REQUEST_METHOD']!=='POST')fail(405,'Method not allowed.');
    try{
        originCheck($cfg);csrfCheck($_POST['csrf']??null);
        rate($db,$cfg,'login-ip',$_SERVER['REMOTE_ADDR']??'',15,900);
        $user=txt($_POST['username']??null,80,true);$password=$_POST['password']??'';
        if(!is_string($password)||strlen($password)>72||str_contains($password,"\0"))fail(400,'Invalid login.');
        if($role==='setup'){
            if(!preg_match('/^[a-f0-9]{64}$/D',$cfg['setup_key']??'')||!is_string($_POST['setup_key']??null)||!hash_equals($cfg['setup_key'],$_POST['setup_key']))fail(403,'Invalid setup key.');
            if(!preg_match('/^[A-Za-z0-9][A-Za-z0-9_.-]{2,79}$/D',$user))fail(400,'Username must use at least three letters, numbers, dots, hyphens or underscores.');
            $hash=password_hash(passwordValue($password),PASSWORD_DEFAULT);
            tx($db,function()use($db,$user,$hash){one($db,'SELECT id FROM pf_setup_lock WHERE id=1 FOR UPDATE');if(one($db,'SELECT id FROM pf_admins LIMIT 1'))fail(409,'Administrator setup is already complete.');q($db,'INSERT INTO pf_admins(id,username,password_hash) VALUES(?,?,?)',[uid(),$user,$hash]);});
            go('/admin');
        }
        rate($db,$cfg,'login-account-'.$role,strtolower($user),10,900);
        $u=$role==='admin'?one($db,'SELECT id,password_hash,auth_version FROM pf_admins WHERE username=?',[$user]):one($db,'SELECT id,password_hash,auth_version FROM pf_members WHERE login_id=? AND active=1 AND password_hash IS NOT NULL',[strtoupper($user)]);
        // Known-valid dummy bcrypt hash reduces differences between unknown user and bad password.
        $hash=$u['password_hash']??'$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';
        $verified=password_verify($password,$hash);
        if(!$u||!$verified)fail(401,'Invalid username / Login ID or password.');
        startLogin($role,$u);go('/'.$role);
    }catch(HttpError $e){http_response_code($e->status);loginForm($role,$e->getMessage());}
}
const INVOICE_SQL='SELECT c.*,m.name AS member_name,m.login_id,COALESCE((SELECT SUM(p.amount_paise) FROM pf_payments p WHERE p.charge_id=c.id AND p.voided_at IS NULL),0) AS paid_paise FROM pf_charges c JOIN pf_members m ON m.id=c.member_id';
const PAYMENT_SQL='SELECT p.*,c.member_id,c.label AS fee_label,m.name AS member_name,m.login_id FROM pf_payments p JOIN pf_charges c ON c.id=p.charge_id JOIN pf_members m ON m.id=c.member_id';
function adminData(PDO $db):array {
    return ['batches'=>many($db,'SELECT * FROM pf_batches ORDER BY active DESC,name'),
    'members'=>many($db,'SELECT m.id,m.login_id,m.name,m.phone,m.email,m.batch_id,m.joined_on,m.plan,m.active,m.created_at,(m.password_hash IS NOT NULL) AS portal_enabled,b.name AS batch_name FROM pf_members m LEFT JOIN pf_batches b ON b.id=m.batch_id ORDER BY m.active DESC,m.name'),
    'charges'=>many($db,INVOICE_SQL.' ORDER BY c.due_on DESC,c.created_at DESC'),'payments'=>many($db,PAYMENT_SQL.' ORDER BY p.paid_on DESC,p.created_at DESC'),
    'plans'=>many($db,'SELECT * FROM pf_nutrition ORDER BY plan_date DESC,updated_at DESC'),
    'leads'=>many($db,'SELECT id,name,phone,slot,goal,interest,status,created_at FROM pf_leads ORDER BY created_at DESC'),'today'=>date('Y-m-d')];
}
function adminAction(PDO $db,string $path,array $d):array {
    $id=$d['id']??null;
    if($path==='batches'){
        $a=[txt($d['name']??null,90,true),txt($d['time_slot']??null,100)];
        if($id){$id=existsRow($db,'pf_batches',$id);q($db,'UPDATE pf_batches SET name=?,time_slot=?,active=? WHERE id=?',[...$a,($d['active']??true)===false?0:1,$id]);}
        else q($db,'INSERT INTO pf_batches(id,name,time_slot) VALUES(?,?,?)',[uid(),...$a]);
    }elseif($path==='members'){
        $phone=txt($d['phone']??null,30);if($phone!==''&&!preg_match('/^[+0-9 ()-]{7,30}$/D',$phone))fail(400,'Enter a valid phone number.');
        $batch=txt($d['batch_id']??null,32);if($batch!=='')existsRow($db,'pf_batches',$batch);
        $a=[lid($d['login_id']??null),txt($d['name']??null,100,true),$phone,email($d['email']??null),$batch?:null,day($d['joined_on']??null),txt($d['plan']??null,80)];
        $password=$d['password']??'';$hash=null;
        if($password!=='')$hash=password_hash(passwordValue($password),PASSWORD_DEFAULT);
        if($id){
            $id=existsRow($db,'pf_members',$id);
            tx($db,function()use($db,$id,$d,$a,$hash){
                one($db,'SELECT id FROM pf_members WHERE id=? FOR UPDATE',[$id]);
                q($db,'UPDATE pf_members SET login_id=?,name=?,phone=?,email=?,batch_id=?,joined_on=?,plan=?,active=? WHERE id=?',[...$a,($d['active']??true)===false?0:1,$id]);
                if($hash!==null)q($db,'UPDATE pf_members SET password_hash=?,auth_version=auth_version+1 WHERE id=?',[$hash,$id]);
                if(($d['active']??true)===false)q($db,'UPDATE pf_members SET auth_version=auth_version+1 WHERE id=?',[$id]);
            });
        }else q($db,'INSERT INTO pf_members(id,login_id,name,phone,email,batch_id,joined_on,plan,password_hash) VALUES(?,?,?,?,?,?,?,?,?)',[uid(),...$a,$hash]);
    }elseif($path==='charges'){
        q($db,'INSERT INTO pf_charges(id,member_id,label,due_on,amount_paise,note) VALUES(?,?,?,?,?,?)',[uid(),existsRow($db,'pf_members',$d['member_id']??null),txt($d['label']??null,120,true),day($d['due_on']??null),paise($d['amount']??null),txt($d['note']??null,300)]);
    }elseif($path==='payments'){
        $charge=txt($d['charge_id']??null,32,true);$amt=paise($d['amount']??null);$method=txt($d['method']??null,30,true);
        if(!in_array($method,['Cash','UPI','Card','Bank transfer','Other'],true))fail(400,'Select a payment method.');
        $pay=uid();$values=[$pay,$charge,$amt,day($d['paid_on']??null),$method,txt($d['reference']??null,120),txt($d['note']??null,300)];
        tx($db,function()use($db,$charge,$amt,$values){
            $c=one($db,'SELECT amount_paise FROM pf_charges WHERE id=? FOR UPDATE',[$charge]);if(!$c)fail(404,'Fee record not found.');
            $paid=one($db,'SELECT COALESCE(SUM(amount_paise),0) AS paid FROM pf_payments WHERE charge_id=? AND voided_at IS NULL',[$charge]);
            if((int)$c['amount_paise']-(int)$paid['paid']<$amt)fail(409,'Payment exceeds remaining amount.');
            q($db,'INSERT INTO pf_payments(id,charge_id,amount_paise,paid_on,method,reference,note) VALUES(?,?,?,?,?,?,?)',$values);
        });return ['ok'=>true,'id'=>$pay];
    }elseif($path==='payments/void'){
        $id=txt($id,32,true);$reason=txt($d['reason']??null,240,true);
        tx($db,function()use($db,$id,$reason){
            $p=one($db,'SELECT charge_id FROM pf_payments WHERE id=?',[$id]);if(!$p)fail(404,'Payment not found.');
            one($db,'SELECT id FROM pf_charges WHERE id=? FOR UPDATE',[$p['charge_id']]);
            if(!q($db,'UPDATE pf_payments SET voided_at=CURRENT_TIMESTAMP,void_reason=? WHERE id=? AND voided_at IS NULL',[$reason,$id])->rowCount())fail(409,'Payment already voided.');
        });
    }elseif($path==='nutrition'){
        $scope=txt($d['scope']??null,12,true);if(!in_array($scope,['batch','member'],true))fail(400,'Select batch or member.');
        $target=existsRow($db,$scope==='batch'?'pf_batches':'pf_members',$d['target_id']??null);
        $values=[$scope,$target,day($d['plan_date']??null),txt($d['title']??null,100,true)];
        foreach(['breakfast'=>500,'lunch'=>500,'dinner'=>500,'snack'=>500,'guidance'=>700] as $k=>$max)$values[]=txt($d[$k]??null,$max);
        if(!array_filter(array_slice($values,4),fn($v)=>$v!==''))fail(400,'Add a meal or guidance note.');
        q($db,'INSERT INTO pf_nutrition(id,scope,target_id,plan_date,title,breakfast,lunch,dinner,snack,guidance) VALUES(?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),breakfast=VALUES(breakfast),lunch=VALUES(lunch),dinner=VALUES(dinner),snack=VALUES(snack),guidance=VALUES(guidance),updated_at=CURRENT_TIMESTAMP',[uid(),...$values]);
    }elseif($path==='nutrition/remove')q($db,'DELETE FROM pf_nutrition WHERE id=?',[txt($id,32,true)]);
    elseif($path==='leads/status'){
        $status=txt($d['status']??null,12,true);if(!in_array($status,['new','contacted','closed'],true))fail(400,'Invalid lead status.');
        q($db,'UPDATE pf_leads SET status=? WHERE id=?',[$status,txt($id,32,true)]);
    }elseif($path==='leads/remove')q($db,'DELETE FROM pf_leads WHERE id=?',[txt($id,32,true)]);
    else fail(404,'Not found.');
    return ['ok'=>true];
}
function memberData(PDO $db,array $u):array {
    $m=one($db,'SELECT m.id,m.login_id,m.name,m.plan,m.batch_id,m.joined_on,b.name AS batch_name FROM pf_members m LEFT JOIN pf_batches b ON b.id=m.batch_id WHERE m.id=? AND m.active=1',[$u['id']]);
    if(!$m)fail(404,'Member profile unavailable.');
    $d=day($_GET['date']??date('Y-m-d'));
    $charges=many($db,'SELECT c.id,c.label,c.due_on,c.amount_paise,COALESCE((SELECT SUM(p.amount_paise) FROM pf_payments p WHERE p.charge_id=c.id AND p.voided_at IS NULL),0) AS paid_paise FROM pf_charges c WHERE c.member_id=? ORDER BY c.due_on DESC',[$m['id']]);
    $payments=many($db,'SELECT p.id,p.paid_on,p.method,p.amount_paise,c.label AS fee_label FROM pf_payments p JOIN pf_charges c ON c.id=p.charge_id WHERE c.member_id=? AND p.voided_at IS NULL ORDER BY p.paid_on DESC',[$m['id']]);
    $plan=one($db,"SELECT title,plan_date,breakfast,lunch,dinner,snack,guidance,scope FROM pf_nutrition WHERE plan_date=? AND ((scope='member' AND target_id=?) OR (scope='batch' AND target_id=?)) ORDER BY CASE scope WHEN 'member' THEN 0 ELSE 1 END LIMIT 1",[$d,$m['id'],$m['batch_id']??'']);
    return ['member'=>$m,'charges'=>$charges,'payments'=>$payments,'plan'=>$plan,'date'=>$d];
}
function lead(PDO $db,array $cfg,array $d,string $root):array {
    rate($db,$cfg,'lead-ip',$_SERVER['REMOTE_ADDR']??'',5,900);
    $content=json_decode(file_get_contents($root.'/config/content.json'),true,32,JSON_THROW_ON_ERROR);
    if(($content['demo']??true)!==false)fail(503,'Trial capture has not been activated.');
    $name=txt($d['name']??null,80,true);$phone=txt($d['phone']??null,30,true);
    $slot=txt($d['slot']??null,100,true);$goal=txt($d['goal']??null,100,true);
    if(strlen($name)<2||!preg_match('/^\+?[1-9]\d{6,14}$/D',$phone)||($d['consent']??false)!==true||($d['website']??'')!==''||!in_array($slot,$content['slots'],true)||!in_array($goal,$content['goals'],true))fail(422,'Invalid trial details.');
    q($db,'INSERT INTO pf_leads(id,name,phone,slot,goal,interest,consent) VALUES(?,?,?,?,?,?,1)',[uid(),$name,$phone,$slot,$goal,txt($d['selection']??null,150)]);return ['ok'=>true];
}
$path=rtrim(parse_url($_SERVER['REQUEST_URI']??'/',PHP_URL_PATH)?:'/','/')?:'/';
$api=str_starts_with($path,'/api/');
try{
    $cfg=require $private.'/settings.php';
    if(!is_array($cfg)||!preg_match('~^https://[a-zA-Z0-9.-]+$~D',$cfg['origin']??'')||!preg_match('/^[a-f0-9]{64}$/D',$cfg['rate_key']??'')||empty($cfg['db_name'])||empty($cfg['db_user'])||empty($cfg['db_password']))fail(503,'Private database configuration is incomplete.');
    if(!((!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off')||($_SERVER['SERVER_PORT']??'')==='443'))fail(403,'HTTPS is required for the gym portal.');
    if(strtolower($_SERVER['HTTP_HOST']??'')!==strtolower((string)parse_url($cfg['origin'],PHP_URL_HOST)))fail(403,'Use the configured canonical domain.');
    $db=new PDO('mysql:host='.$cfg['db_host'].';dbname='.$cfg['db_name'].';charset=utf8mb4',$cfg['db_user'],$cfg['db_password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
    ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');ini_set('session.gc_maxlifetime','1800');
    session_name('PF_GYM_SID');session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);session_start();
    if($path==='/setup'){if(one($db,'SELECT id FROM pf_admins LIMIT 1'))fail(404,'Not found.');processLogin($db,$cfg,'setup');}
    if($path==='/logout'){
        if($_SERVER['REQUEST_METHOD']!=='POST')fail(405,'Method not allowed.');
        originCheck($cfg);csrfCheck($_POST['csrf']??null);$_SESSION=[];setcookie(session_name(),'', ['expires'=>time()-3600,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);session_destroy();go('/');
    }
    if($path==='/admin'||$path==='/member'){
        $role=substr($path,1);
        if($_SERVER['REQUEST_METHOD']==='POST'||!sessionUser($db,$role))processLogin($db,$cfg,$role);
        if($_SERVER['REQUEST_METHOD']!=='GET')fail(405,'Method not allowed.');template($private,$role);
    }
    if($path==='/api/session'){if($_SERVER['REQUEST_METHOD']!=='GET')fail(405,'Method not allowed.');$a=sessionUser($db,'admin');$m=sessionUser($db,'member');output(['signedIn'=>(bool)($a||$m),'isAdmin'=>(bool)$a]);}
    if($path==='/api/lead')output(lead($db,$cfg,jsonBody($cfg,false),$root),201);
    if(str_starts_with($path,'/api/admin/')){
        requireRole($db,'admin');
        if($path==='/api/admin/data'&&$_SERVER['REQUEST_METHOD']==='GET')output(adminData($db));
        output(adminAction($db,substr($path,11),jsonBody($cfg)));
    }
    if($path==='/api/member'){if($_SERVER['REQUEST_METHOD']!=='GET')fail(405,'Method not allowed.');output(memberData($db,requireRole($db,'member')));}
    fail(404,'Not found.');
}catch(HttpError $e){if($api)output(['error'=>$e->getMessage()],$e->status);http_response_code($e->status);header('Content-Type: text/plain; charset=utf-8');echo $e->getMessage();}
catch(PDOException $e){$duplicate=$e->getCode()==='23000';if(!$duplicate)error_log('Palwal Fitness database request failed.');$message=$duplicate?'A unique record already exists or a linked record is invalid.':'Database unavailable. Check the configuration and SQL import.';if($api)output(['error'=>$message],$duplicate?409:503);http_response_code($duplicate?409:503);header('Content-Type: text/plain; charset=utf-8');echo $message;}
catch(Throwable $e){error_log('Palwal Fitness request failed.');if($api)output(['error'=>'Unable to complete request.'],500);http_response_code(500);header('Content-Type: text/plain; charset=utf-8');echo 'Unable to complete request. Check hosting PHP and configuration.';}
