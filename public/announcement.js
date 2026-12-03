(() => {
  // To publish an announcement, fill in the title/message and set active to true.
  // Set active to false to return to the blank bamboo banner without a ribbon.
  const announcement = {
    active: false,
    title: '',
    message: '',
  };

  if (new URLSearchParams(location.search).get('view') === 'kitchen') return;
  if (!announcement.active || !announcement.title.trim()) return;

  const banner = document.getElementById('announcement');
  if (banner) {
    document.getElementById('announcement-title').textContent = announcement.title;
    document.getElementById('announcement-message').textContent = announcement.message;
    banner.querySelector('.announcement-copy').hidden = false;
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-labelledby', 'announcement-title');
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
  ribbon.textContent = 'New announcement';
  ribbon.setAttribute('aria-label', `Read announcement: ${announcement.title}`);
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
