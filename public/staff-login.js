const params = new URLSearchParams(location.search);
document.getElementById('next').value = params.get('next') === 'menu' ? 'menu' : '';
const messages = new Map([
  ['invalid', ['密码不正确，请重试。', 'Incorrect password. Try again.']],
  ['locked', ['尝试次数过多，请稍后再试。', 'Too many attempts. Try again in a few minutes.']],
  ['unavailable', ['员工登录暂不可用。', 'Staff sign-in is unavailable.']],
]);
const message = messages.get(params.get('status'));
if (message) {
  const error = document.getElementById('login-error');
  const chinese = document.createElement('span');
  chinese.className = 'zh';
  chinese.lang = 'zh-Hans';
  chinese.textContent = message[0];
  const english = document.createElement('span');
  english.className = 'en';
  english.textContent = message[1];
  error.append(chinese, english);
  error.hidden = false;
}
