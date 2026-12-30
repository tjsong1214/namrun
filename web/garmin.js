// 가민에서 허용하고 돌아왔을 때 결과를 알려준다.
const SAY = {
  ok: ['가민과 연결됐어요!', '이제 달리고 가민 커넥트에 동기화하면 기록이 저절로 들어와요.'],
  cancel: ['연결을 멈췄어요', '가민 화면에서 허용하지 않으면 기록이 들어오지 않아요. 앱에서 다시 시도할 수 있어요.'],
  late: ['시간이 지났어요', '앱으로 돌아가서 가민 연결을 다시 눌러주세요.'],
  used: ['이미 연결된 가민 계정이에요', '다른 멤버가 쓰고 있는 가민 계정이에요. 관리자에게 알려주세요.'],
  fail: ['연결하지 못했어요', '앱으로 돌아가서 다시 해주세요. 계속 안 되면 관리자에게 알려주세요.'],
};
const [title, text] = SAY[new URLSearchParams(location.search).get('r')] ?? SAY.fail;
document.getElementById('title').textContent = title;
document.getElementById('text').textContent = text;
// 아이폰 앱 안에서 열렸으면 닫을 창이 없으므로 돌아가는 버튼을 보여준다.
if (navigator.standalone) {
  const a = document.createElement('a'); a.href = './'; a.textContent = '앱으로 돌아가기';
  document.getElementById('guide').replaceWith(a);
}
