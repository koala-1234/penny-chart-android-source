// Pine Script v5 lexer: source text -> token list with layout tokens (nl / indent / dedent).
// Token: {t:'num'|'str'|'color'|'id'|'kw'|'op'|'nl'|'indent'|'dedent'|'eof', v, line}
// Layout rules (same as TradingView): a block level is 4 spaces or 1 tab; a line wrapped inside ( ) / [ ], a line whose indent is
// not a multiple of 4, a line that follows a line ending in an operator/comma, or one that starts with and/or/?/:/binary-op
// continues the previous logical line.
export class PineError extends Error {
 constructor(line,message){super(message);this.line=line;this.pineLine=line;}
}
const KW=new Set(['if','else','for','to','by','in','while','switch','break','continue','var','varip','and','or','not','true','false','import','export']);
const OPS3=[];
const OPS2=[':=','==','!=','<=','>=','+=','-=','*=','/=','%=','=>'];
const OPS1='+-*/%<>=?:()[],.';
// last token of a line after which the next line continues the expression
const CONT_END=new Set([',','+','-','*','/','%','==','!=','<','>','<=','>=','=',':=','+=','-=','*=','/=','%=','?',':','(','[','.','and','or','not']);
// first token of a line that continues the previous one
const CONT_START=new Set(['and','or','?',':','*','/','%','==','!=','<','>','<=','>=','+','.']);
export function tokenize(src){
 const lines=String(src).replace(/\r\n?/g,'\n').split('\n');
 const toks=[];let depth=0,stack=[0],version=null,lastCode=0;
 const push=(t,v,line)=>toks.push({t,v,line});
 const lastSig=()=>{for(let i=toks.length-1;i>=0;i--){const k=toks[i].t;if(k!=='nl'&&k!=='indent'&&k!=='dedent')return toks[i];}return null;};
 for(let ln=0;ln<lines.length;ln++){
  let line=ln+1,s=lines[ln],p=0;
  if(depth===0){
   let ind=0;
   while(p<s.length&&(s[p]===' '||s[p]==='\t')){ind+=s[p]==='\t'?4:1;p++;}
   if(p>=s.length)continue;
   if(s[p]==='/'&&s[p+1]==='/'){const m=/^\/\/\s*@version\s*=\s*(\d+)/.exec(s.slice(p));if(m&&version==null)version=+m[1];continue;}
   const sig=lastSig();
   // does this line continue the previous logical line?
   let first=null;{const m=/^(and\b|or\b|[?:*\/%.+]|==|!=|<=|>=|<|>)/.exec(s.slice(p));if(m)first=m[1];}
   let cont=false;
   if(sig){
    if(ind%4!==0)cont=true;
    else if((sig.t==='op'||sig.t==='kw')&&CONT_END.has(sig.v)&&sig.v!=='=>')cont=true;
    else if(first&&CONT_START.has(first)&&!(first==='.'&&/^\.\d/.test(s.slice(p))))cont=true;
   }else if(ind%4!==0)throw new PineError(line,"들여쓰기 오류: 첫 문장의 들여쓰기가 4칸(또는 탭)의 배수가 아닙니다");
   if(!cont){
    if(toks.length&&toks[toks.length-1].t!=='nl')push('nl',null,lastCode);
    const lvl=ind/4,top=stack[stack.length-1];
    if(lvl>top){
     if(lvl!==top+1)throw new PineError(line,"들여쓰기 오류: 한 번에 한 단계(4칸)만 들여쓸 수 있습니다");
     stack.push(lvl);push('indent',null,line);
    }else if(lvl<top){
     while(stack[stack.length-1]>lvl){stack.pop();push('dedent',null,line);}
     if(stack[stack.length-1]!==lvl)throw new PineError(line,"들여쓰기 오류: 이전 블록과 들여쓰기 수준이 맞지 않습니다");
    }
   }
  }
  lastCode=line;
  // tokenise the rest of the line
  while(p<s.length){
   const c=s[p];
   if(c===' '||c==='\t'){p++;continue;}
   if(c==='/'&&s[p+1]==='/'){const m=/^\/\/\s*@version\s*=\s*(\d+)/.exec(s.slice(p));if(m&&version==null)version=+m[1];break;}
   if(/[0-9]/.test(c)||(c==='.'&&/[0-9]/.test(s[p+1]||''))){
    const m=/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(p));
    push('num',parseFloat(m[0]),line);p+=m[0].length;continue;
   }
   if(c==='"'||c==="'"){
    const startLine=line,triple=s.slice(p,p+3)===c.repeat(3),delimiter=triple?c.repeat(3):c;
    let j=p+delimiter.length,out='',ok=false;
    for(;;){
     if(j>=s.length){
      const continuation=lines[ln+1];
      if(continuation===undefined||(!triple&&!/^[ \t]+/.test(continuation)))break;
      ln++;s=continuation;line=lastCode=ln+1;
      // Wrapped single-quoted/double-quoted strings add one space, not a
      // newline or their indentation. Triple delimiters preserve literal text.
      out+=triple?'\n':' ';j=triple?0:/^[ \t]+/.exec(s)[0].length;continue;
     }
     const d=s[j];
     if(d==='\\'){if(j+1>=s.length)break;const e=s[j+1];out+=e==='n'?'\n':e==='t'?'\t':e;j+=2;continue;}
     if(s.startsWith(delimiter,j)){ok=true;j+=delimiter.length;break;}
     out+=d;j++;
    }
    if(!ok)throw new PineError(startLine,"문자열이 닫히지 않았습니다");
    push('str',out,startLine);p=j;continue;
   }
   if(c==='#'){
    const m=/^#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![0-9a-zA-Z_])/.exec(s.slice(p));
    if(!m)throw new PineError(line,"잘못된 색상 리터럴입니다");
    push('color','#'+m[1].toLowerCase(),line);p+=m[0].length;continue;
   }
   if(/[A-Za-z_]/.test(c)||c.charCodeAt(0)>127){
    const m=/^[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*/.exec(s.slice(p));
    push(KW.has(m[0])?'kw':'id',m[0],line);p+=m[0].length;continue;
   }
   const two=s.substr(p,2);
   if(OPS2.includes(two)){push('op',two,line);p+=2;continue;}
   if(OPS1.includes(c)){
    if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth=Math.max(0,depth-1);
    push('op',c,line);p++;continue;
   }
   if(c==='{'||c==='}')throw new PineError(line,"중괄호 { } 문법은 지원하지 않습니다");
   throw new PineError(line,((s,v)=>{if(v)for(const k of Object.keys(v))s=s.split('{'+k+'}').join(String(v[k]));return s;})("알 수 없는 문자: {p0}",{p0:(c)}));
  }
 }
 if(depth>0)throw new PineError(toks.length?toks[toks.length-1].line:lastCode,"괄호가 닫히지 않았습니다");
 if(toks.length&&toks[toks.length-1].t!=='nl')push('nl',null,lastCode);
 while(stack.length>1){stack.pop();push('dedent',null,lastCode);}
 push('eof',null,lastCode+1);
 return {tokens:toks,version};
}
