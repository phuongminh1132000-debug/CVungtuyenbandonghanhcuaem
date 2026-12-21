const form = document.querySelector('.auth form');
const card = document.querySelector('.auth');
if (form && card && 'fetch' in window) {
  let busy = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const button = form.querySelector('button');
    button.disabled = true;
    card.querySelector('.error')?.remove();
    function showError(message) {
      const error = document.createElement('p');
      error.className = 'error';
      error.setAttribute('role', 'alert');
      error.textContent = message;
      form.before(error);
      button.disabled = false;
      busy = false;
    }
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        body: new URLSearchParams(new FormData(form)),
        credentials: 'same-origin'
      });
      if (!response.ok || !response.redirected ||
          new URL(response.url).origin !== location.origin ||
          new URL(response.url).pathname !== '/') {
        const setup = new URL(form.action).pathname === '/setup';
        showError(response.status === 429 ? 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.' :
          setup ? 'Kiểm tra mật khẩu và phần nhập lại rồi thử lại.' : 'Mật khẩu chưa đúng. Vui lòng thử lại.');
        return;
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        location.replace('/');
        return;
      }
      card.classList.add('leaving');
      setTimeout(() => location.replace('/'), 320);
    } catch {
      showError('Chưa kết nối được. Vui lòng thử lại.');
    }
  });
}
