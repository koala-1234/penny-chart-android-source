// Pine Script v5 parser: tokens -> AST (recursive descent + precedence climbing).
// Statements: Decl{kind,name,init,typ} TupleDecl{names,init} Assign{name,op,value} ExprStmt{expr} If{cond,then,else}
//   For{name,from,to,by,body} ForIn{names,iter,body} While{cond,body} Switch{subject,cases[{test,body}],default} Break Continue
//   FuncDef{name,params[{name,def}],body[]}   bodies are arrays of statements
// Expressions: Num Str Bool Color Ident Unary Binary Ternary Index Member Call{callee,args[{name,value}]} Tuple + (If|Switch|For|While as values)
import {PineError} from './lexer.mjs';
const BIN_PREC={'or':1,'and':2,'==':3,'!=':3,'<':4,'>':4,'<=':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
const ASSIGN_OPS=new Set(['=',':=','+=','-=','*=','/=','%=']);
const UNSUPPORTED_STMT={
 import:"import(라이브러리 가져오기)는 지원하지 않습니다",export:"export는 지원하지 않습니다",
 type:"type(사용자 정의 타입, UDT)은 지원하지 않습니다",method:"method(사용자 정의 메서드)는 지원하지 않습니다",
 library:"library()는 지원하지 않습니다(indicator만 지원)",enum:"enum은 지원하지 않습니다"
};
export function parse(tokens){
 let pos=0;
 const peek=(k=0)=>tokens[Math.min(pos+k,tokens.length-1)];
 const next=()=>tokens[pos++];
 const isOp=(v,k=0)=>{const t=peek(k);return t.t==='op'&&t.v===v;};
 const isKw=(v,k=0)=>{const t=peek(k);return t.t==='kw'&&t.v===v;};
 const err=(msg,t=peek())=>{throw new PineError(t.line,msg);};
 const expectOp=v=>{const t=peek();if(t.t==='op'&&t.v===v)return next();err(((s,v)=>{if(v)for(const k of Object.keys(v))s=s.split('{'+k+'}').join(String(v[k]));return s;})("'{p0}'가 필요합니다 (발견: {p1})",{p0:(v),p1:(desc(t))}));};
 const desc=t=>t.t==='eof'?"파일 끝":t.t==='nl'?"줄 끝":t.t==='indent'?"들여쓰기":t.t==='dedent'?"내어쓰기":String(t.v);
 function endStmt(){
  const t=peek();
  if(t.t==='nl'){next();return;}
  if(t.t==='op'&&t.v===','){next();return;}   // `a = 1, b = 2` : several statements on one line
  const prev=tokens[pos-1];
  if(t.t==='eof'||t.t==='dedent'||(prev&&prev.t==='dedent'))return;
  err(((s,v)=>{if(v)for(const k of Object.keys(v))s=s.split('{'+k+'}').join(String(v[k]));return s;})("문장이 끝나야 하는 위치에 예상치 못한 토큰이 있습니다: {p0}",{p0:(desc(t))}));
 }
 function parseBlock(){
  if(peek().t!=='nl')err("블록은 줄바꿈 후 들여쓰기로 시작해야 합니다");
  next();
  if(peek().t!=='indent')err("들여쓰기된 블록이 필요합니다");
  next();
  const body=[];
  while(peek().t!=='dedent'&&peek().t!=='eof')body.push(parseStatement());
  if(peek().t==='dedent')next();
  return body;
 }
 // body of `=>` / switch case: inline expression or indented block
 function parseBodyAfterArrow(){
  if(peek().t==='nl'&&peek(1).t==='indent')return parseBlock();
  const body=[];
  for(;;){body.push(parseStatement());const p=tokens[pos-1];if(!(p&&p.t==='op'&&p.v===','))break;}   // statements separated by commas stay on this line
  return body;
 }
 function matchParen(i){ // index of the ')' matching '(' at i
  let d=0;
  for(let j=i;j<tokens.length;j++){
   const t=tokens[j];
   if(t.t==='op'&&(t.v==='('||t.v==='['))d++;
   else if(t.t==='op'&&(t.v===')'||t.v===']')){d--;if(d===0)return j;}
   else if(t.t==='nl'||t.t==='eof')return -1;
  }
  return -1;
 }
 // typed declaration lookahead: [Type] name '=' ; returns index offset after type or -1
 function typeLen(k=0){
  let i=k;const t=peek(i);
  if(t.t!=='id')return -1;
  i++;
  if(isOp('.',i)&&peek(i+1).t==='id')i+=2;
  if(isOp('<',i)){
   let d=0;
   for(;;){const u=peek(i);if(u.t==='op'&&u.v==='<')d++;else if(u.t==='op'&&u.v==='>'){d--;if(d===0){i++;break;}}else if(!(u.t==='id'||(u.t==='op'&&(u.v==='.'||u.v===','))))return -1;i++;}
  }
  if(isOp('[',i)&&isOp(']',i+1))i+=2;
  return i-k;
 }
 function parseStatement(){
  const t=peek(),line=t.line;
  if(t.t==='kw'){
   switch(t.v){
    case 'if':return parseIf();
    case 'for':return parseFor();
    case 'while':return parseWhile();
    case 'switch':return parseSwitch();
    case 'break':next();endStmt();return {type:'Break',line};
    case 'continue':next();endStmt();return {type:'Continue',line};
    case 'import':{
     // Resolution and exact-version validation belong to the library linker.
     next();let path='';
     while(peek().t!=='nl'&&peek().t!=='eof'&&!(peek().t==='id'&&peek().v==='as'))path+=String(next().v);
     let alias=null;
     if(peek().t==='id'&&peek().v==='as'){next();const a=next();alias=a.v;}
     if(!/^[A-Za-z0-9_]+\/[A-Za-z0-9_]+\/[1-9][0-9]*$/.test(path))err("잘못된 라이브러리 경로입니다: "+path,t);
     endStmt();
     return {type:'Import',lib:path,alias,line};
    }
    case 'export':next();return {...parseStatement(),exported:true};
    case 'var':case 'varip':{
     next();
     while(peek().t==='id'&&['series','simple','const','input'].includes(peek().v)&&peek(1).t==='id')next();
     let typ=null;const n=typeLen(0);
     if(n>0&&peek(n).t==='id'&&isOp('=',n+1)){typ=readType(n);}
     const nm=peek();
     if(nm.t!=='id')err("변수 이름이 필요합니다");
     next();expectOp('=');
     const init=parseExpr();endStmt();
     return {type:'Decl',kind:t.v,name:nm.v,init,typ,line};
    }
   }
  }
  if(t.t==='id'){
   if(['const','simple','series','input'].includes(t.v)&&peek(1).t==='id'){const tl=typeLen(1);if(tl>0&&peek(1+tl).t==='id'&&isOp('=',2+tl)){next();return parseStatement();}}
   if(t.v==='type'&&peek(1).t==='id'&&peek(2).t==='nl')return parseTypeDef();
   if(t.v==='enum'&&peek(1).t==='id'&&peek(2).t==='nl')return parseEnumDef();
   if(t.v==='method'&&peek(1).t==='id'&&isOp('(',2)){next();const f=parseFuncDef();f.isMethod=true;return f;}
   if(UNSUPPORTED_STMT[t.v]&&(peek(1).t==='id'||t.v==='library')&&!isOp('=',1)&&!isOp('(',1)&&t.v!=='type'&&t.v!=='enum'&&t.v!=='method')err(UNSUPPORTED_STMT[t.v]);
   // function definition: name(params) =>
   if(isOp('(',1)){
    const m=matchParen(pos+1);
    if(m>0&&tokens[m+1].t==='op'&&tokens[m+1].v==='=>')return parseFuncDef();
   }
   // typed declaration: Type name =
   const n=typeLen(0);
   if(n>0&&peek(n).t==='id'&&isOp('=',n+1)){
    const typ=readType(n);const nm=next();next();
    const init=parseExpr();endStmt();
    return {type:'Decl',kind:null,name:nm.v,init,typ,line};
   }
   if(peek(1).t==='op'&&ASSIGN_OPS.has(peek(1).v)){
    const nm=next(),op=next().v;
    const val=parseExpr();endStmt();
    if(op==='=')return {type:'Decl',kind:null,name:nm.v,init:val,typ:null,line};
    return {type:'Assign',name:nm.v,op,value:val,line};
   }
  }
  // tuple declaration [a, b] = expr
  if(t.t==='op'&&t.v==='['){
   const m=matchParen(pos);
   if(m>0&&tokens[m+1].t==='op'&&tokens[m+1].v==='='){
    next();const names=[];
    while(!isOp(']')){const x=next();if(x.t!=='id')err("튜플 선언에는 변수 이름만 쓸 수 있습니다",x);names.push(x.v);if(isOp(','))next();}
    next();next();
    const init=parseExpr();endStmt();
    return {type:'TupleDecl',names,init,line};
   }
  }
  const e=parseExpr();
  if(peek().t==='op'&&ASSIGN_OPS.has(peek().v)){
   if(e.type==='Member'&&peek().v!=='='){const op=next().v,val=parseExpr();endStmt();return {type:'FieldAssign',target:e,op,value:val,line};}
   if(e.type==='Member'){const op=next().v,val=parseExpr();endStmt();return {type:'FieldAssign',target:e,op:':=',value:val,line};}
   err("이 형태의 대입은 지원하지 않습니다(배열 요소 직접 대입 불가: array.set 을 쓰세요)");
  }
  endStmt();
  return {type:'ExprStmt',expr:e,line};
 }
 function readType(n){let s='';for(let i=0;i<n;i++)s+=String(next().v);return s;}
function parseTypeDef(){
  const line=next().line,name=next().v;next();
  if(peek().t!=='indent')err("type 본문은 들여쓰기가 필요합니다");next();
  const fields=[];
  while(peek().t!=='dedent'&&peek().t!=='eof'){
   if(peek().t==='nl'){next();continue;}
   while(peek().t==='id'&&['series','simple','const','input','varip','var'].includes(peek().v)&&peek(1).t==='id')next();
   if(isKw('var')||isKw('varip'))next();
   const tl=typeLen(0);
   if(!(tl>0&&peek(tl).t==='id'))err("필드는 \"자료형 이름 [= 기본값]\" 형태여야 합니다");
   const typ=readType(tl),fn=next().v;let def=null;
   if(isOp('=')){next();def=parseExpr();}
   endStmt();fields.push({name:fn,typ,def});
  }
  if(peek().t==='dedent')next();
  return {type:'TypeDef',name,fields,line};
 }
 function parseEnumDef(){
  const line=next().line,name=next().v;next();
  if(peek().t!=='indent')err("enum 본문은 들여쓰기가 필요합니다");next();
  const fields=[];
  while(peek().t!=='dedent'&&peek().t!=='eof'){
   if(peek().t==='nl'){next();continue;}
   const f=next();if(f.t!=='id')err("enum 멤버 이름이 필요합니다",f);
   let title=f.v;if(isOp('=')){next();const v=next();if(v.t!=='str')err("enum 멤버의 제목은 문자열이어야 합니다",v);title=v.v;}
   endStmt();fields.push({name:f.v,title});
  }
  if(peek().t==='dedent')next();
  return {type:'EnumDef',name,fields,line};
 }
 function parseFuncDef(){
  const line=peek().line,name=next().v;next();
  const params=[];
  while(!isOp(')')){
   // optional qualifier and type before the name
   while(peek().t==='id'&&['series','simple','const','input'].includes(peek().v)&&peek(1).t==='id')next();
   let a=peek(),typ=null;
   const tl=typeLen(0);
   if(tl>0&&peek(tl).t==='id'){typ=readType(tl);a=peek();}
   if(a.t!=='id')err("매개변수 이름이 필요합니다");
   next();
   let def=null;if(isOp('=')){next();def=parseExpr();}
   params.push({name:a.v,def,typ});
   if(isOp(','))next();else if(!isOp(')'))err("',' 또는 ')'가 필요합니다");
  }
  next();expectOp('=>');
  const body=parseBodyAfterArrow();
  return {type:'FuncDef',name,params,body,line};
 }
 function parseIf(){
  const line=next().line;
  const cond=parseExpr();const then=parseBlock();let els=null;
  if(isKw('else')){
   next();
   if(isKw('if'))els=[parseIf()];else els=parseBlock();
  }
  return {type:'If',cond,then,else:els,line};
 }
 function parseFor(){
  const line=next().line;
  if(isOp('[')){
   next();const names=[];
   while(!isOp(']')){const x=next();if(x.t!=='id')err("for 변수 이름이 필요합니다",x);names.push(x.v);if(isOp(','))next();}
   next();
   if(!isKw('in'))err("'in'이 필요합니다");next();
   const iter=parseExpr();return {type:'ForIn',names,iter,body:parseBlock(),line};
  }
  const nm=next();if(nm.t!=='id')err("for 변수 이름이 필요합니다",nm);
  if(isKw('in')){next();const iter=parseExpr();return {type:'ForIn',names:[nm.v],iter,body:parseBlock(),line};}
  expectOp('=');
  const from=parseExpr();
  if(!isKw('to'))err("'to'가 필요합니다");next();
  const to=parseExpr();let by=null;
  if(isKw('by')){next();by=parseExpr();}
  return {type:'For',name:nm.v,from,to,by,body:parseBlock(),line};
 }
 function parseWhile(){
  const line=next().line;const cond=parseExpr();
  return {type:'While',cond,body:parseBlock(),line};
 }
 function parseSwitch(){
  const line=next().line;
  let subject=null;
  if(peek().t!=='nl')subject=parseExpr();
  if(peek().t!=='nl')err("switch 다음에는 줄바꿈이 필요합니다");next();
  if(peek().t!=='indent')err("switch 본문은 들여쓰기가 필요합니다");next();
  const cases=[];let def=null;
  while(peek().t!=='dedent'&&peek().t!=='eof'){
   if(isOp('=>')){next();def=parseBodyAfterArrow();continue;}
   const test=parseExpr();expectOp('=>');
   cases.push({test,body:parseBodyAfterArrow()});
  }
  if(peek().t==='dedent')next();
  return {type:'Switch',subject,cases,default:def,line};
 }
 // ---- expressions ----
 function parseExpr(){return parseTernary();}
 function parseTernary(){
  const c=parseBin(1);
  if(isOp('?')){
   const line=next().line;const a=parseTernary();expectOp(':');const b=parseTernary();
   return {type:'Ternary',cond:c,a,b,line};
  }
  return c;
 }
 function parseBin(minPrec){
  let l=parseUnary();
  for(;;){
   const t=peek();
   if(!(t.t==='op'||t.t==='kw'))break;
   const pr=BIN_PREC[t.v];
   if(!pr||pr<minPrec)break;
   next();
   const r=parseBin(pr+1);
   l={type:'Binary',op:t.v,l,r,line:t.line};
  }
  return l;
 }
 function parseUnary(){
  const t=peek();
  if((t.t==='op'&&(t.v==='-'||t.v==='+'))||(t.t==='kw'&&t.v==='not')){
   next();const a=parseUnary();return {type:'Unary',op:t.v,arg:a,line:t.line};
  }
  return parsePostfix();
 }
 function isGenericCall(){ // current token '<' after identifier chain, pattern < type, ... > (
  let i=0,d=0;
  for(;;){
   const u=peek(i);
   if(u.t==='op'&&u.v==='<')d++;
   else if(u.t==='op'&&u.v==='>'){d--;if(d===0)return isOp('(',i+1);}
   else if(!(u.t==='id'||(u.t==='op'&&(u.v==='.'||u.v===','||u.v==='['||u.v===']'))))return false;
   i++;if(i>40)return false;
  }
 }
 function parsePostfix(){
  let e=parsePrimary();
  if(e.blockExpr)return e;
  for(;;){
   const t=peek();
   if(t.t!=='op')break;
   if(t.v==='.'){
    next();const n=next();if(n.t!=='id'&&n.t!=='kw')err("멤버 이름이 필요합니다",n);
    e={type:'Member',obj:e,prop:n.v,line:t.line};
   }else if(t.v==='['){
    next();const idx=parseExpr();expectOp(']');
    e={type:'Index',obj:e,idx,line:t.line};
   }else if(t.v==='('){
    next();e={type:'Call',callee:e,args:parseArgs(),line:t.line};
   }else if(t.v==='<'&&(e.type==='Member'||e.type==='Ident')&&isGenericCall()){
    let d=0;do{const u=next();if(u.v==='<')d++;else if(u.v==='>')d--;}while(d>0);
   }else break;
  }
  return e;
 }
 function parseArgs(){
  const args=[];
  while(!isOp(')')){
   if(peek().t==='eof')err("')'가 필요합니다");
   if((peek().t==='id'||peek().t==='kw')&&isOp('=',1)){
    const n=next();next();args.push({name:n.v,value:parseExpr()});
   }else args.push({name:null,value:parseExpr()});
   if(isOp(','))next();else if(!isOp(')'))err(((s,v)=>{if(v)for(const k of Object.keys(v))s=s.split('{'+k+'}').join(String(v[k]));return s;})("',' 또는 ')'가 필요합니다 (발견: {p0})",{p0:(desc(peek()))}));
  }
  next();return args;
 }
 function parsePrimary(){
  const t=peek();
  switch(t.t){
   case 'num':next();return {type:'Num',v:t.v,line:t.line};
   case 'str':next();return {type:'Str',v:t.v,line:t.line};
   case 'color':next();return {type:'Color',v:t.v,line:t.line};
   case 'id':next();return {type:'Ident',name:t.v,line:t.line};
   case 'kw':
    if(t.v==='true'||t.v==='false'){next();return {type:'Bool',v:t.v==='true',line:t.line};}
    if(t.v==='if'||t.v==='for'||t.v==='while'||t.v==='switch'){const n=t.v==='if'?parseIf():t.v==='for'?parseFor():t.v==='while'?parseWhile():parseSwitch();n.blockExpr=true;return n;}   // a block value ends the statement: no postfix ([ . ( ) after the dedent
    break;
   case 'op':
    if(t.v==='('){next();const e=parseExpr();expectOp(')');return e;}
    if(t.v==='['){
     next();const items=[];
     while(!isOp(']')){items.push(parseExpr());if(isOp(','))next();else if(!isOp(']'))err("',' 또는 ']'가 필요합니다");}
     next();return {type:'Tuple',items,line:t.line};
    }
    break;
  }
  err(((s,v)=>{if(v)for(const k of Object.keys(v))s=s.split('{'+k+'}').join(String(v[k]));return s;})("예상치 못한 토큰: {p0}",{p0:(desc(t))}));
 }
 const body=[];
 while(peek().t!=='eof'){
  if(peek().t==='nl'){next();continue;}
  if(peek().t==='indent'||peek().t==='dedent')err("들여쓰기 오류: 블록을 여는 문장 없이 들여쓰기되었습니다");
  body.push(parseStatement());
 }
 return {type:'Program',body};
}
