// ─────────────────────────────────────────────────────────────
//  학교별 설정 파일 — 이 파일만 고치면 됩니다. (README.md 참고)
// ─────────────────────────────────────────────────────────────
export const CONFIG = {
  schoolName: '미림마이스터고등학교',

  // Firebase 콘솔 > 프로젝트 설정 > 내 앱(웹) 의 firebaseConfig 를 그대로 붙여 넣습니다.
  // null 이면 "체험 모드"(이 브라우저에만 저장, 로그인 없음)로 동작합니다.
  firebase: {
    apiKey: 'AIzaSyCKGcDGyp5iI_46OzDptWA_gPhHpXAUASk',
    authDomain: 'school-budget-7468e.firebaseapp.com',
    projectId: 'school-budget-7468e',
    storageBucket: 'school-budget-7468e.firebasestorage.app',
    messagingSenderId: '654122365133',
    appId: '1:654122365133:web:52bde6da129ae58c633984',
  },
  /* 예시
  firebase: {
    apiKey: 'AIza...',
    authDomain: 'my-school-budget.firebaseapp.com',
    projectId: 'my-school-budget',
    storageBucket: 'my-school-budget.firebasestorage.app',
    appId: '1:0000000000:web:xxxxxxxx',
  },
  */

  // 로그인 허용 학교 이메일 도메인 (여러 개 가능). firestore.rules 의 값과 같아야 합니다.
  allowedDomains: ['e-mirim.hs.kr'],

  // 최초 관리자 이메일. firestore.rules 의 isOwner() 목록과 같아야 합니다.
  // 그 밖의 사용자는 앱의 [설정 > 사용자 관리]에서 관리자가 이메일을 등록해야 들어올 수 있습니다.
  ownerEmails: ['ham@e-mirim.hs.kr'],

  // 로그인 방식: 'google' (Google Workspace 학교 계정) 또는 'microsoft' (Microsoft 365 학교 계정)
  authProvider: 'google',

  // 파일(공문·증빙) 저장 위치
  //  'firestore' : Firestore 에 조각내어 저장. 무료(Spark) 요금제에서 동작. 파일당 maxFileMB 이하 권장
  //  'storage'   : Cloud Storage 사용. Blaze(종량제) 요금제 필요. storage.rules 도 배포해야 함
  fileBackend: 'firestore',
  maxFileMB: 15,
};
