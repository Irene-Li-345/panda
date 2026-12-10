(async () => {
  if (new URLSearchParams(location.search).get('view') === 'kitchen') return;
  let announcement;
  try {
    const response = await fetch('/api/announcement', {cache: 'no-store'});
    if (!response.ok) return;
    announcement = await response.json();
  } catch {
    return;
  }
  if (!announcement.title && !announcement.message) return;

  const banner = document.getElementById('announcement');
  if (banner) {
    document.getElementById('announcement-title').textContent = announcement.title;
    document.getElementById('announcement-message').textContent = announcement.message;
    banner.querySelector('.announcement-copy').hidden = false;
    banner.setAttribute('role', 'region');
    document.getElementById('announcement-title').hidden = !announcement.title;
    document.getElementById('announcement-message').hidden = !announcement.message;
    if (announcement.title) banner.setAttribute('aria-labelledby', 'announcement-title');
    else banner.setAttribute('aria-label', 'Announcement');
  }

  const brand = document.querySelector('header .brand');
  if (!brand) return;
  const group = document.createElement('div');
  group.className = 'brand-announcement';
  brand.before(group);
  group.append(brand);
  const ribbon = document.createElement('a');
  ribbon.className = 'announcement-ribbon';
  ribbon.href = banner ? '#announcement' : './#announcement';
  ribbon.textContent = 'New Announcement';
  group.append(ribbon);

  const focusAnnouncement = () => {
    if (banner && location.hash === '#announcement') {
      banner.focus({preventScroll: true});
      banner.scrollIntoView({block: 'start'});
    }
  };
  ribbon.addEventListener('click', () => {
    if (banner) banner.focus({preventScroll: true});
  });
  window.addEventListener('hashchange', focusAnnouncement);
  focusAnnouncement();
})();
