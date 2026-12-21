const byId = id => document.getElementById(id);
byId('person-name').textContent = profile.name;
byId('intro').textContent = profile.intro;
if (!profile.sample) byId('sample-note').hidden = true;
function addText(parent, tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  parent.appendChild(element);
  return element;
}
profile.personal.forEach(([label, value]) => {
  const item = document.createElement('dl');
  item.className = 'detail';
  item.style.margin = '0';
  addText(item, 'dt', label);
  addText(item, 'dd', value);
  byId('personal').appendChild(item);
});
profile.journey.forEach(([title, description]) => {
  const item = document.createElement('article');
  item.className = 'milestone';
  addText(item, 'h3', title);
  addText(item, 'p', description);
  byId('journey').appendChild(item);
});
['traits', 'values', 'partner'].forEach(key => {
  profile[key].forEach(([title, description]) => {
    const card = document.createElement('article');
    card.className = 'card';
    addText(card, 'h3', title);
    addText(card, 'p', description);
    byId(key).appendChild(card);
  });
});
byId('finance').textContent = profile.finance;
byId('closing-text').textContent = profile.closing;

const menu = byId('menu');
menu.addEventListener('click', () => {
  const opening = byId('mobile-nav').hidden;
  byId('mobile-nav').hidden = !opening;
  menu.setAttribute('aria-expanded', String(opening));
});
byId('mobile-nav').addEventListener('click', event => {
  if (event.target.closest('a')) {
    byId('mobile-nav').hidden = true;
    menu.setAttribute('aria-expanded', 'false');
  }
});

// Thử phát khi mở trang, sau đó thử lại khi người xem tương tác nếu cần.
const audio = byId('background-audio');
const musicButton = byId('music');
const musicStatus = byId('music-status');
if (profile.audioFile) {
  audio.src = profile.audioFile;
  musicStatus.textContent = 'Đang bật nhạc nền.';
} else {
  musicButton.disabled = true;
  musicStatus.textContent = 'Chưa thêm tệp nhạc nền.';
}
function startMusic() {
  if (!profile.audioFile) return;
  audio.play().catch(() => {
    musicStatus.textContent = 'Nhạc sẽ thử phát khi bạn tương tác với trang.';
  });
}
function retryMusicOnInteraction(event) {
  if (event.target.closest('#music, #enter-profile')) return;
  startMusic();
}
if (profile.audioFile) {
  document.addEventListener('pointerdown', retryMusicOnInteraction);
  document.addEventListener('keydown', retryMusicOnInteraction);
  startMusic();
}
byId('enter-profile').addEventListener('click', startMusic);
musicButton.addEventListener('click', () => {
  if (audio.paused) startMusic();
  else audio.pause();
});
audio.addEventListener('play', () => {
  document.removeEventListener('pointerdown', retryMusicOnInteraction);
  document.removeEventListener('keydown', retryMusicOnInteraction);
  musicButton.setAttribute('aria-pressed', 'true');
  byId('music-label').textContent = 'Tắt nhạc';
  musicStatus.textContent = 'Nhạc đang phát.';
});
audio.addEventListener('pause', () => {
  musicButton.setAttribute('aria-pressed', 'false');
  byId('music-label').textContent = 'Bật nhạc';
  musicStatus.textContent = 'Nhạc đã tạm dừng.';
});
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('section-visible');
        observer.unobserve(entry.target);
      }
    });
  }, {threshold: .05, rootMargin: '0px 0px -4% 0px'});
  document.querySelectorAll('.section, .closing').forEach(section => {
    section.classList.add('section-reveal');
    observer.observe(section);
  });
}

const letter = byId('letter-intro');
const openLetter = byId('open-letter');
if (letter && openLetter) {
  letter.hidden = false;
  document.body.classList.add('letter-locked');
  openLetter.addEventListener('click', () => {
    startMusic();
    openLetter.disabled = true;
    document.body.classList.remove('letter-locked');
    letter.classList.add('leaving');
    const finish = () => {
      letter.hidden = true;
      byId('person-name').setAttribute('tabindex', '-1');
      byId('person-name').focus({preventScroll:true});
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else setTimeout(finish, 700);
  }, {once:true});
}