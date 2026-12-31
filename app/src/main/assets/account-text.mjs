// Words of Settings > Account sync, in the language chosen on the Radar tab.
import {homeLang} from './home-text.mjs';
export const TEXT={ko:{
 title:'계정 동기화',off:'로그인하지 않았습니다. 로그인하지 않아도 앱은 그대로 쓸 수 있습니다.',busy:'맞추는 중…',ok:'{p0}에 맞췄습니다',last:'마지막으로 맞춘 때 {p0}',ask:'두 곳에서 다르게 고친 항목이 {p0}개 있습니다',big:'맞추지 못한 항목: {p0}',
 hint:'웹 차트와 같은 아이디로 로그인하면 관심종목, 차트 그림, 알림을 PC와 똑같이 맞춥니다. 이 폰에 있던 내용은 지우지 않고 계정 내용과 합칩니다.',
 privacy:'API 키, 증권 계좌, 주문은 올리지 않습니다. 올린 내용은 회원 서버에 저장되고, 탈퇴하면 함께 지워집니다. PC와의 QR 연결은 그대로 쓸 수 있습니다.',
 id:'아이디',pw:'비밀번호',login:'로그인',join:'웹에서 회원가입',logging:'로그인하는 중…',logout:'로그아웃',loggedOut:'로그아웃했습니다. 이 폰의 내용은 그대로 있습니다.',terms:'바뀐 이용약관이 있습니다. 웹 차트에 로그인해 확인해 주세요.',
 now:'지금 맞추기',askOpen:'겹친 항목 고르기',kinds:'맞출 항목',take:'가져오기',fromIndicators:'다른 기기의 지표',fromLayout:'다른 폰의 화면 설정',tookIndicators:'다른 기기의 지표를 내 지표에 넣었습니다.',takeAsk:'이 폰의 내 지표를 {p0}의 지표로 바꿀까요?',takeLayoutAsk:'이 폰의 차트·화면 설정을 {p0}의 설정으로 바꿀까요?',noIndicators:'이 폰에서 쓸 수 있는 지표가 없습니다.',
 'kind.watch':'관심종목','kind.drawings':'차트 그림','kind.alerts':'알림','kind.indicators':'지표 설정','kind.layout-phone':'화면 설정 (폰)',
 askTitle:'어느 쪽을 쓸까요?',askHint:'이 폰과 다른 기기에서 같은 항목을 서로 다르게 고쳤습니다. 고르기 전에는 양쪽 모두 그대로 둡니다.',mine:'이 폰',theirs:'계정에 있는 것',allMine:'모두 이 폰 것으로',allTheirs:'모두 계정 것으로',later:'나중에',save:'적용',none:'(지움)',group:'그룹 이름 ({p0})',
 'err.network':'서버에 연결하지 못했습니다. 인터넷이 되면 다시 맞춥니다.','err.bad_credentials':'아이디나 비밀번호가 맞지 않습니다.','err.invalid_id':'아이디는 영문 4~20자입니다.','err.rate_limited':'시도가 너무 잦습니다. 잠시 뒤에 다시 하세요.','err.blocked':'이 지역이나 접속망에서는 쓸 수 없습니다.','err.not_signed_in':'로그인이 끝났습니다. 다시 로그인하세요.','err.too_large':'저장할 내용이 너무 큽니다.','err.secure_storage':'휴대폰 보안 저장소를 쓸 수 없어 로그인할 수 없습니다.','err.locked':'먼저 Penny 잠금을 해제해 주세요.','err.server':'서버가 응답하지 않습니다. 잠시 뒤에 다시 맞춥니다.'
},en:{
 title:'Account sync',off:'Not signed in. The app works the same without an account.',busy:'Syncing…',ok:'Synced {p0}',last:'last synced {p0}',ask:'Items changed differently in two places: {p0}',big:'Could not be synced: {p0}',
 hint:'Sign in with your web chart ID to keep your watchlist, drawings and alerts the same as on your PC. What is on this phone is kept and joined with your account.',
 privacy:'API keys, broker accounts and orders are never sent. Synced items are stored on the member server and erased when you delete the account. The QR link with a PC keeps working.',
 id:'ID',pw:'Password',login:'Sign in',join:'Sign up on the web',logging:'Signing in…',logout:'Sign out',loggedOut:'Signed out. Everything on this phone stays.',terms:'The terms have changed. Sign in to the web chart to review them.',
 now:'Sync now',askOpen:'Choose versions',kinds:'What to sync',take:'Get',fromIndicators:'Indicators from another device',fromLayout:'Screen settings from another phone',tookIndicators:'The indicators are now in your list.',takeAsk:'Replace your indicators on this phone with those of {p0}?',takeLayoutAsk:'Replace the chart and screen settings of this phone with those of {p0}?',noIndicators:'None of those indicators can be used on this phone.',
 'kind.watch':'Watchlist','kind.drawings':'Chart drawings','kind.alerts':'Alerts','kind.indicators':'Indicator settings','kind.layout-phone':'Screen settings (phone)',
 askTitle:'Which version should be kept?',askHint:'The same item was changed differently on this phone and on another device. Both stay as they are until you choose.',mine:'This phone',theirs:'In the account',allMine:'All from this phone',allTheirs:'All from the account',later:'Later',save:'Apply',none:'(deleted)',group:'Group name ({p0})',
 'err.network':'Could not reach the server. It will sync again when you are online.','err.bad_credentials':'The ID or password is not right.','err.invalid_id':'An ID has 4 to 20 letters.','err.rate_limited':'Too many tries. Wait a moment and try again.','err.blocked':'Not available from this region or network.','err.not_signed_in':'You have been signed out. Sign in again.','err.too_large':'There is too much to store.','err.secure_storage':'The secure storage of this phone is not available, so signing in is not possible.','err.locked':'Unlock Penny first.','err.server':'The server is not answering. It will sync again shortly.'
}};
export const tr=(key,vars={})=>String(TEXT[homeLang()][key]??key).replace(/\{(\w+)\}/g,(m,k)=>vars[k]??m);
