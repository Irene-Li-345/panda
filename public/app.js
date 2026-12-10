const menuCategories = [
  'Soups', 'Appetizers', 'Fried Rice', 'Chow Mein or Chop Suey', 'Lo Mein',
  'Chow Fun or Mein Fun', 'Moo Shu', 'Egg Foo Young', 'Vegetable Dishes',
  'Pork', 'Poultry', 'Beef', 'Seafood', 'Combination Platters',
  'Healthy Entrées', 'Chef’s Specials', 'Other', 'Luncheon Special',
];
const splitCategories = {
  'Chow Mein or Chop Suey': ['Chow Mein', 'Chop Suey'],
  'Chow Fun or Mein Fun': ['Chow Fun', 'Mein Fun'],
};
const splitCategory = group => Object.hasOwn(splitCategories, group) ? splitCategories[group] : undefined;
const defaultMenu = globalThis.PANDA_MENU;
// Retire the original prototype entries, including copies in saved Staff menus.
// The photographed dishes have separate IDs and remain available.
const retiredSampleIds = new Set(['scallion', 'dumplings', 'tso', 'broccoli', 'lomein', 'rice']);
const normalizeMenu = dishes => dishes.filter(dish => !retiredSampleIds.has(dish[0])).map(dish => {
  const split = splitCategory(dish[2]);
  if (split) {
    const group = split.find(name => dish[1].toLowerCase().includes(name.toLowerCase())) ?? split[0];
    return [dish[0], dish[1], group, ...dish.slice(3)];
  }
  if (!['Entrées', 'Rice & Noodles'].includes(dish[2])) return dish;
  const updated = dish.slice();
  updated[2] = defaultMenu.find(item => item[0] === dish[0])?.[2] ?? dish[2];
  return updated;
});
// Shared staff edits arrive through the API; obsolete sample menus in browser
// storage must not replace the photographed menu on a fresh visit.
const loadMenu = () => normalizeMenu(defaultMenu);
let menu = loadMenu();
let sharedRevision = -1;
let savingMenu = false;
const availableCategories = () => [...new Set([...menuCategories.flatMap(group => splitCategory(group) ?? group), ...menu.map(dish => dish[2])])];
const staffCategories = availableCategories;
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
// Restaurant-selected favorites reference the regular menu, including all sizes.
const popularDishIds = new Set([
  'dinner-1-0-0', 'dinner-1-0-1', // Wonton Soup
  'dinner-9-0-0', // Egg Roll
  'dinner-13-0-0', // Fried Chicken Wings
  'dinner-20-0-0', // Crab Rangoon
  'dinner-27-0-0', 'dinner-27-0-1', // Boneless Honey Ribs
  'dinner-28-0-0', 'dinner-28-0-1', // BBQ Ribs
  'dinner-71-0-0', // Mixed Vegetable Delight
  'dinner-76-0-0', // Roast Pork with Broccoli
  'dinner-87-0-0', // Chicken with Broccoli
  'dinner-90-0-0', // Sweet & Sour Chicken
  'dinner-102-0-0', // Pepper Steak with Onion
  'dinner-103-0-0', // Beef with Broccoli
  'page2-115', // Shrimp with Broccoli
  'page2-d', // Steamed Chicken with Broccoli
  'page2-s1', // General Tso's Chicken
  'page2-s2', // Sesame Chicken
  'page2-s4', // Crispy Chicken with Orange Flavor
  'page2-s17', // Dragon & Phoenix
  'page2-s18', // Singapore Noodles (no white rice)
]);
const $ = id => document.getElementById(id);
const paletteToggle = $('palette-toggle');
const paletteKey = 'panda-prototype-theme';
function setPalette(classic) {
  document.documentElement.dataset.theme = classic ? 'classic' : 'bamboo';
  paletteToggle.setAttribute('aria-pressed', String(classic));
}
setPalette(localStorage.getItem(paletteKey) === 'classic');
paletteToggle.onclick = () => {
  const classic = paletteToggle.getAttribute('aria-pressed') !== 'true';
  localStorage.setItem(paletteKey, classic ? 'classic' : 'bamboo');
  setPalette(classic);
};
window.addEventListener('storage', event => {
  if (event.key === paletteKey) setPalette(event.newValue === 'classic');
});
const money = cents => (cents / 100).toLocaleString('en-US', {style: 'currency', currency: 'USD'});
const time = value => new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit'}).format(value);
const cardPaymentNote = '$15 minimum for cards and Apple Pay.';
const orderPrefix = 'panda-prototype-order:';
const latestPickupKey = 'panda-prototype-latest-pickup';
const kitchenNames = {
  'Scallion Pancakes': '葱油饼',
  Dumplings: '饺子',
  'Pork Dumplings': '猪肉饺子',
  'General Tso’s Chicken': '左宗棠鸡',
  'Beef with Broccoli': '西兰花牛肉',
  'Vegetable Lo Mein': '蔬菜捞面',
  'Chicken Fried Rice': '鸡肉炒饭',
};
const pauseKey = 'panda-prototype-paused';
const paused = () => localStorage.getItem(pauseKey) === 'true';
const kitchen = $('kitchen');
const cart = new Map();
const lines = () => menu.filter(([id]) => cart.has(id)).map(
  ([id, name, , , price, chinese]) => ({name, price, chinese, quantity: cart.get(id)})
);
let category = 'All';
let selectedCategoryCard;
let challenge;
let countdown;
let audio;
let soundEnabled = false;
let ringing;
let currentTone;
let seen = new Set();

function groupDishSizes(dishes) {
  const pairs = new Map();
  for (const dish of dishes) {
    const size = dish[1].match(/ \((Pint|Quart)\)$/);
    if (!size) continue;
    const key = JSON.stringify([dish[2], dish[1].slice(0, -size[0].length)]);
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(dish);
  }
  const grouped = new Map();
  for (const variants of pairs.values()) {
    if (variants.length !== 2 || !variants.some(d => d[1].endsWith('(Pint)'))
      || !variants.some(d => d[1].endsWith('(Quart)'))) continue;
    variants.sort((a, b) => Number(a[1].endsWith('(Quart)')) - Number(b[1].endsWith('(Quart)')));
    for (const dish of variants) grouped.set(dish[0], variants);
  }
  const emitted = new Set();
  return dishes.flatMap(dish => {
    const variants = grouped.get(dish[0]);
    if (!variants) return [[dish]];
    if (emitted.has(variants)) return [];
    emitted.add(variants);
    return [variants];
  });
}

function matchesWithOneTypo(term, word) {
  if (Math.abs(term.length - word.length) > 1) return false;
  let index = 0;
  while (index < term.length && term[index] === word[index]) index++;

  if (term.length > word.length) return term.slice(index + 1) === word.slice(index);
  if (word.length > term.length) return term.slice(index) === word.slice(index + 1);
  return term.slice(index + 1) === word.slice(index + 1) ||
    (term[index] === word[index + 1] && term[index + 1] === word[index] &&
      term.slice(index + 2) === word.slice(index + 2));
}

function showMenu() {
  const terms = $('search').value.toLowerCase().match(/\S+/g) ?? [];
  const dishes = groupDishSizes(menu.filter(([id, , group]) =>
    category === 'All' || group === category || (category === 'Popular' && popularDishIds.has(id))));
  const findMatches = allowTypos => dishes.filter(variants => variants.some(([, name, , , , chinese]) => {
    const names = [name.toLowerCase(), (chinese || '').toLowerCase()];
    const words = allowTypos ? names[0].match(/[a-z]+/g) ?? [] : [];
    return terms.every(term => names.some(value => value.includes(term)) ||
      (allowTypos && /^[a-z]{3,}$/.test(term) && words.some(word => matchesWithOneTypo(term, word))));
  }));
  const exactMatches = findMatches(false);
  const matches = exactMatches.length || !terms.length ? exactMatches : findMatches(true);
  const suggestion = !exactMatches.length && matches.length ? '<p>Did you mean one of these dishes?</p>' : '';
  const lunchNote = category === 'Luncheon Special'
    ? '<p>Served 6 days a week until 3:00 PM with pork fried rice. White rice on request.</p>' : '';
  $('dishes').innerHTML = lunchNote + suggestion + (matches.map(variants => {
    const [id, name, , description, price, chinese] = variants[0];
    if (variants.length === 2) {
      const title = name.replace(/ \((Pint|Quart)\)$/, '');
      const chineseTitle = (chinese || '').replace(/（[大小]份）$/, '');
      const sharedDescription = variants.every(d => d[3] === description);
      return `<article class="dish dish-with-sizes"><div><strong>${escapeHtml(title)}</strong>
        ${chineseTitle ? `<p lang="zh">${escapeHtml(chineseTitle)}</p>` : ''}
        ${sharedDescription && description ? `<p>${escapeHtml(description)}</p>` : ''}</div>
        <div class="dish-sizes" role="group" aria-label="${escapeHtml(title)} sizes">
        ${variants.map(([sizeId, sizeName, , sizeDescription, sizePrice]) => {
          const size = sizeName.endsWith('(Pint)') ? 'Pint' : 'Quart';
          return `<div class="dish-size"><strong class="dish-size-label">${size}</strong>
            <div class="dish-size-action"><button data-add="${escapeHtml(sizeId)}" aria-label="Add ${escapeHtml(sizeName)}">+ Add</button>
            <strong>${money(sizePrice)}</strong></div>
            ${!sharedDescription && sizeDescription ? `<p>${escapeHtml(sizeDescription)}</p>` : ''}</div>`;
        }).join('')}</div></article>`;
    }
    return `<article class="dish"><div><strong>${escapeHtml(name)}</strong>
      ${chinese ? `<p lang="zh">${escapeHtml(chinese)}</p>` : ''}
      ${description ? `<p>${escapeHtml(description)}</p>` : ''}</div>
      <div class="dish-action"><strong>${money(price)}</strong>
      <button data-add="${escapeHtml(id)}" aria-label="Add ${escapeHtml(name)}">+ Add</button></div></article>`;
  }).join('') || (category === 'Popular' && !query
    ? '<p>Popular dishes will be added soon.</p>'
    : '<p>No dishes match your search.</p>'));
}

function openCategory(group, focusHeading = false) {
  category = group;
  $('category-browser').hidden = true;
  $('category-detail').hidden = false;
  $('menu-results').hidden = false;
  $('category-title').textContent = group === 'All' ? 'All dishes' : group;
  showMenu();
  if (focusHeading) $('category-title').focus();
}

function showCategories() {
  $('search').value = '';
  category = 'All';
  $('category-browser').hidden = false;
  $('category-detail').hidden = true;
  $('menu-results').hidden = true;
  selectedCategoryCard?.focus();
}

function showCart() {
  $('cart-items').innerHTML = menu.filter(([id]) => cart.has(id)).map(([id, name]) =>
    `<div class="cart-line"><span>${escapeHtml(name)}</span><div class="quantity">
      <button data-change="-1" data-id="${escapeHtml(id)}" aria-label="Remove one ${escapeHtml(name)}">−</button>
      <span>${cart.get(id)}</span>
      <button data-change="1" data-id="${escapeHtml(id)}" aria-label="Add one ${escapeHtml(name)}">+</button>
    </div></div>`
  ).join('') || '<p class="muted">Your cart is empty.</p>';
  $('total').textContent = money(lines().reduce((sum, line) => sum + line.price * line.quantity, 0));
  $('checkout').disabled = !cart.size || paused();
  $('checkout').textContent = paused() ? 'Online ordering paused' : 'Continue to checkout';
}

function changeQuantity(id, delta) {
  const quantity = Math.min(20, (cart.get(id) || 0) + delta);
  if (quantity > 0) cart.set(id, quantity);
  else cart.delete(id);
  showCart();
}

function requestCode() {
  challenge = undefined;
  clearInterval(countdown);
  $('dialog-title').textContent = 'Pickup checkout';
  $('checkout-content').innerHTML = `<p>Pickup only in Lambertville, NJ · About 15 minutes · Pay at pickup</p>
    <p class="muted">${cardPaymentNote}</p>
    <form id="phone-form"><label>Phone number<input type="tel" id="phone" required maxlength="24"
    placeholder="(609) 555-0142" autocomplete="off"></label>
    <p class="muted">Use a sample number. The prototype simulates Twilio and sends no texts.</p>
    <p class="error" id="phone-error" role="alert"></p><button class="button">Get a code</button></form>`;
  $('phone-form').addEventListener('submit', event => {
    event.preventDefault();
    const phone = $('phone').value.trim();
    const digits = phone.replace(/\D/g, '');
    if (!/^[+\d ().-]+$/.test(phone) || !/^(1)?[2-9]\d{2}[2-9]\d{6}$/.test(digits)) {
      $('phone-error').textContent = 'Enter a valid 10-digit U.S. phone number.';
      return;
    }
    verifyCode();
  });
  $('phone').focus();
}

function verifyCode() {
  clearInterval(countdown);
  challenge = {code: String(100000 + Math.floor(Math.random() * 900000)), expires: Date.now() + 300000};
  $('dialog-title').textContent = 'Verify your phone';
  $('checkout-content').innerHTML = `<p>Simulated text code <strong>${challenge.code}</strong></p>
    <p id="expiry"></p><form id="code-form"><label>Six-digit code
    <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>
    <p class="error" id="code-error" role="alert"></p><button class="button" id="submit-order">Place pickup order</button></form>
    <div class="staff-actions"><button id="new-code">Get a new code</button><button id="change-phone">Change number</button></div>`;
  const updateExpiry = () => {
    const seconds = Math.max(0, Math.ceil((challenge.expires - Date.now()) / 1000));
    $('expiry').textContent = seconds ? `Code expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Code expired. Get a new code to continue.';
    $('submit-order').disabled = !seconds;
    if (!seconds) clearInterval(countdown);
  };
  updateExpiry();
  countdown = setInterval(updateExpiry, 500);
  $('new-code').onclick = verifyCode;
  $('change-phone').onclick = requestCode;
  $('code-form').onsubmit = event => {
    event.preventDefault();
    if (!challenge || Date.now() >= challenge.expires) return updateExpiry();
    if ($('code').value !== challenge.code) {
      $('code-error').textContent = 'That code doesn’t match. Try again.';
      return;
    }
    if (paused()) {
      $('code-error').textContent = 'Online ordering is paused. Your cart is still available.';
      return;
    }
    saveOrder();
  };
  $('code').focus();
}

function saveOrder() {
  const created = Date.now();
  const number = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().padStart(7, '0');
  const order = {number, created, pickup: created + 15 * 60000, items: lines()};
  try {
    localStorage.setItem(orderPrefix + number, JSON.stringify(order));
  } catch {
    $('code-error').textContent = 'We couldn’t save the order. Please try again.';
    return;
  }
  clearInterval(countdown);
  challenge = undefined;
  cart.clear();
  showCart();
  try { localStorage.setItem(latestPickupKey, number); } catch {}
  $('dialog-title').textContent = 'Order received';
  $('checkout-content').innerHTML = `<p><strong>Order #${number}</strong></p>
    <p>Pick up around <strong>${time(order.pickup)} ET</strong> in Lambertville, NJ.</p>
    <p>Pickup only · Pay at pickup</p><p class="muted">${cardPaymentNote}</p><p class="muted">Simulated text confirmation · No text was sent.</p>
    <p><a class="button" href="pickup.html#${number}">View order and pickup timer</a></p>
    <button class="button" id="done">Done</button>`;
  $('done').onclick = () => $('dialog').close();
  $('done').focus();
}

function stopAlert() {
  clearInterval(ringing);
  currentTone?.disconnect();
  currentTone = undefined;
  $('silence').hidden = true;
}

function alertKitchen() {
  if (!soundEnabled || audio.state !== 'running') return;
  stopAlert();
  $('silence').hidden = false;
  let remaining = 5;
  const play = () => {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(.24, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .3);
    tone.connect(volume).connect(audio.destination);
    currentTone = tone;
    tone.onended = () => {
      if (currentTone !== tone) return;
      currentTone = undefined;
      if (remaining === 0) $('silence').hidden = true;
    };
    tone.start();
    tone.stop(audio.currentTime + .3);
    if (--remaining === 0) clearInterval(ringing);
  };
  play();
  ringing = setInterval(play, 800);
}

function bilingual(element, chinese, english) {
  const zh = document.createElement('span');
  zh.className = 'zh';
  zh.lang = 'zh-Hans';
  zh.textContent = chinese;
  const en = document.createElement('span');
  en.className = 'en';
  en.textContent = english;
  element.replaceChildren(zh, en);
}

const chineseTime = value => new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: false,
}).format(value);

function savedOrders() {
  return Object.keys(localStorage).filter(key => key.startsWith(orderPrefix))
    .map(key => JSON.parse(localStorage.getItem(key))).filter(Boolean)
    .sort((first, second) => second.created - first.created);
}

function showTickets(container, orders, history = false) {
  const tickets = orders.map(order => {
    const ticket = document.createElement('article');
    ticket.className = 'ticket';
    const heading = document.createElement('h3');
    bilingual(heading, '订单 #' + order.number, 'Order #' + order.number);
    const pickup = document.createElement('p');
    bilingual(pickup, `接单 ${chineseTime(order.created)} · 预计自取 ${chineseTime(order.pickup)}`,
      `Received ${time(order.created)} · Pickup around ${time(order.pickup)} ET`);
    const items = document.createElement('ul');
    for (const line of order.items) {
      const item = document.createElement('li');
      bilingual(item, `${line.quantity} × ${line.chinese || kitchenNames[line.name] || line.name}`,
        `${line.quantity} × ${line.name}`);
      items.append(item);
    }
    ticket.append(heading, pickup, items);
    if (!history) {
      const remove = document.createElement('button');
      remove.type = 'button';
      bilingual(remove, '移至历史记录', 'Move to history');
      remove.onclick = () => {
        localStorage.setItem(orderPrefix + order.number, JSON.stringify({
          ...order,
          archived: true,
        }));
        showOrders();
      };
      ticket.append(remove);
    }
    return ticket;
  });
  container.replaceChildren(...tickets);
  if (!orders.length) {
    if (history) bilingual(container, '暂无历史订单', 'No orders in history.');
    else bilingual(container, '暂无订单', 'No active orders.');
  }
}

function showOrders(notify = false) {
  const orders = savedOrders();
  const active = orders.filter(order => !order.archived);
  const history = orders.filter(order => order.archived);
  if (notify && active.some(order => !seen.has(order.number))) alertKitchen();
  seen = new Set(active.map(order => order.number));
  showTickets($('orders'), active);
  showTickets($('history-orders'), history, true);
  $('clear-history').disabled = !history.length;
  if (paused()) bilingual($('pause'), '恢复线上接单', 'Resume online orders');
  else bilingual($('pause'), '暂停线上接单', 'Pause online orders');
}

let editingDish;
let editorPage = 0;
let editorCategory = '';
const editorPageSize = 25;

const chineseCategories = {
  Soups: '汤类', Appetizers: '头台', 'Fried Rice': '炒饭',
  'Chow Mein': '炒面', 'Chop Suey': '什碎', 'Lo Mein': '捞面',
  'Chow Fun': '河粉', 'Mein Fun': '炒米粉', 'Moo Shu': '木须',
  'Egg Foo Young': '芙蓉蛋', 'Vegetable Dishes': '蔬菜类',
  Pork: '猪肉类', Poultry: '家禽类', Beef: '牛肉类', Seafood: '海鲜类',
  'Combination Platters': '脫餐', 'Healthy Entrées': '健康主菜',
  'Chef’s Specials': '厨师特色菜', Other: '其他', 'Luncheon Special': '午餐',
};

function showEditorCategories() {
  const groups = staffCategories();
  if (!groups.includes(editorCategory)) editorCategory = '';
  const container = $('editor-categories');
  const selectedButton = document.activeElement?.closest('button[data-category]');
  const focused = container.contains(selectedButton) ? selectedButton.dataset.category : null;
  container.replaceChildren(...groups.map(group => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.category = group;
    button.setAttribute('aria-pressed', String(group === editorCategory));
    bilingual(button, chineseCategories[group] || '自定义类别', group);
    button.onclick = () => {
      editorCategory = editorCategory === group ? '' : group;
      editorPage = 0;
      showEditableMenu();
    };
    return button;
  }));
  if (focused !== null) {
    Array.from(container.children).find(button => button.dataset.category === focused)?.focus();
  }
}

function showEditableMenu() {
  showEditorCategories();
  const groupOptions = staffCategories().map(group => {
    const option = document.createElement('option');
    option.value = group;
    option.textContent = group;
    return option;
  });
  $('menu-groups').replaceChildren(...groupOptions);
  const query = $('editor-search').value.trim().toLowerCase();
  const matches = menu.filter(([id, name, group, , , chinese]) =>
    (!editorCategory || editorCategory === group) &&
    [name, chinese || kitchenNames[name] || ''].some(value => value.toLowerCase().includes(query)));
  const pageCount = Math.max(1, Math.ceil(matches.length / editorPageSize));
  editorPage = Math.max(0, Math.min(editorPage, pageCount - 1));
  const start = editorPage * editorPageSize;
  bilingual($('menu-result-count'), `找到 ${matches.length} 道菜 · 第 ${editorPage + 1} / ${pageCount} 页`,
    `${matches.length} dishes found · Page ${editorPage + 1} of ${pageCount}`);
  $('editor-previous').disabled = editorPage === 0;
  $('editor-next').disabled = editorPage >= pageCount - 1;
  $('editable-menu').replaceChildren(...matches.slice(start, start + editorPageSize).map(dish => {
    const [id, name, group, , price, chinese] = dish;
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    bilingual(label, chinese || kitchenNames[name] || name, name);
    const groupLabel = document.createElement('small');
    groupLabel.textContent = group;
    label.append(groupLabel);
    const amount = document.createElement('td');
    amount.textContent = money(price);
    const controls = document.createElement('td');
    const button = (zh, en, action) => {
      const control = document.createElement('button');
      control.type = 'button';
      bilingual(control, zh, en);
      control.onclick = action;
      return control;
    };
    controls.append(
      button('编辑', 'Edit', () => openDishForm(dish)),
      button('移除', 'Remove', () => {
        if (!window.confirm(`从菜单移除这道菜？\nRemove ${name} from the menu?`)) return;
        saveMenu(menu.filter(item => item[0] !== id));
      }),
    );
    row.append(label, amount, controls);
    return row;
  }));
}

function applySharedMenu({revision, dishes, additions = []}) {
  if (revision <= sharedRevision) return;
  sharedRevision = revision;
  if (dishes === null && !additions.length) return;
  const ids = new Set(menu.map(dish => dish[0]));
  const updated = normalizeMenu(dishes ?? [...menu, ...additions.filter(dish => !ids.has(dish[0]))]);
  if ($('editable-menu')) {
    menu = updated;
    showEditableMenu();
  } else {
    updateCustomerMenu(updated);
  }
}

async function refreshSharedMenu() {
  try {
    const response = await fetch('/api/menu', {cache: 'no-store'});
    if (response.ok) applySharedMenu(await response.json());
  } catch {
    // Keep showing the last known menu while the local server is unavailable.
  }
}

async function saveMenu(updated) {
  if (savingMenu) return false;
  savingMenu = true;
  try {
    if (sharedRevision < 0) throw Error('Menu connection is not ready');
    const response = await fetch('/api/menu', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({revision: sharedRevision, dishes: updated}),
    });
    if (response.status === 401) {
      window.location.assign('/staff-login.html?next=menu');
      return false;
    }
    if (response.status === 409) {
      applySharedMenu(await response.json());
      const status = $('dish-dialog').open ? $('dish-form-error') : $('menu-editor-status');
      bilingual(status, '其他员工已更新菜单，请检查后重试。', 'Another staff tab updated the menu. Review and try again.');
      return false;
    }
    if (response.status === 503) {
      const status = $('dish-dialog').open ? $('dish-form-error') : $('menu-editor-status');
      bilingual(status, '保存菜单需要共享存储。', 'Saving menu changes requires shared storage.');
      return false;
    }
    if (!response.ok) throw Error('Menu update failed');
    applySharedMenu(await response.json());
  } catch {
    const status = $('dish-dialog').open ? $('dish-form-error') : $('menu-editor-status');
    bilingual(status, '无法保存菜单，请重试。', 'Could not save the menu. Try again.');
    return false;
  } finally {
    savingMenu = false;
  }
  bilingual($('menu-editor-status'), '菜单已保存。', 'Menu saved.');
  return true;
}

function openDishForm(dish) {
  const [id, name, group, description, price, chinese] = dish ?? [];
  editingDish = id;
  const form = $('dish-form');
  form.elements.english.value = name ?? '';
  form.elements.chinese.value = chinese ?? kitchenNames[name] ?? '';
  form.elements.group.value = group ?? '';
  form.elements.description.value = description ?? '';
  form.elements.price.value = price === undefined ? '' : (price / 100).toFixed(2);
  $('dish-form-error').replaceChildren();
  if (dish) bilingual($('dish-form-title'), '编辑菜品', 'Edit dish');
  else bilingual($('dish-form-title'), '添加菜品', 'Add dish');
  $('dish-dialog').showModal();
  form.elements.english.focus();
}

function setupMenuEditor() {
  const form = $('dish-form');
  $('add-dish').onclick = () => openDishForm();
  $('cancel-dish').onclick = () => $('dish-dialog').close();
  const resetPage = () => {
    editorPage = 0;
    showEditableMenu();
  };
  $('editor-search').oninput = resetPage;
  $('editor-previous').onclick = () => { editorPage--; showEditableMenu(); };
  $('editor-next').onclick = () => { editorPage++; showEditableMenu(); };
  form.onsubmit = async event => {
    event.preventDefault();
    const {english, chinese, group, description, price} = form.elements;
    const cents = Math.round(price.valueAsNumber * 100);
    if (!english.value.trim() || !group.value.trim() || !Number.isInteger(cents)
      || cents < 0 || cents > 99999) {
      bilingual($('dish-form-error'), '请输入菜名、类别和有效价格。', 'Enter a name, category, and valid price.');
      return;
    }
    const groupName = group.value.trim();
    if (Object.hasOwn(splitCategories, groupName)) {
      bilingual($('dish-form-error'), '请选择单独的类别。', 'Choose an individual category.');
      return;
    }
    const dish = [editingDish ?? crypto.randomUUID(), english.value.trim(), groupName,
      description.value.trim(), cents, chinese.value.trim()];
    if (editingDish && !menu.some(item => item[0] === editingDish)) {
      bilingual($('dish-form-error'), '这道菜已被移除。', 'This dish has already been removed.');
      return;
    }
    const updated = editingDish ? menu.map(item => item[0] === editingDish ? dish : item) : [...menu, dish];
    if (await saveMenu(updated)) $('dish-dialog').close();
  };
  showEditableMenu();
}

if ($('editable-menu')) {
  setupMenuEditor();
} else if (kitchen) {
  bilingual($('sound'), '开启提示音', 'Enable sound');
  bilingual($('silence'), '关闭本次提示音', 'Silence alert');
  $('sound').onclick = async () => {
    if (soundEnabled) {
      soundEnabled = false;
      stopAlert();
      bilingual($('sound'), '开启提示音', 'Enable sound');
      return;
    }
    audio ??= new AudioContext();
    await audio.resume();
    if (audio.state === 'running') {
      soundEnabled = true;
      bilingual($('sound'), '关闭提示音', 'Disable sound');
    }
  };
  $('silence').onclick = stopAlert;
  const history = document.createElement('details');
  history.className = 'ticket';
  history.id = 'order-history';
  const summary = document.createElement('summary');
  bilingual(summary, '订单历史', 'Order history');
  const clear = document.createElement('button');
  clear.id = 'clear-history';
  clear.type = 'button';
  bilingual(clear, '清空历史记录', 'Clear history');
  clear.onclick = () => {
    const archived = savedOrders().filter(order => order.archived);
    if (!archived.length || !window.confirm(
      '永久清空订单历史？当前订单将保留。\nPermanently clear order history? Active orders will be kept.'
    )) return;
    for (const order of archived) localStorage.removeItem(orderPrefix + order.number);
    showOrders();
  };
  const historyOrders = document.createElement('div');
  historyOrders.id = 'history-orders';
  history.append(summary, historyOrders, clear);
  $('orders').after(history);
  if (location.hash === '#order-history') {
    history.open = true;
    history.scrollIntoView();
  }
  $('pause').onclick = () => {
    localStorage.setItem(pauseKey, String(!paused()));
    showOrders();
  };
  showOrders();
  window.addEventListener('storage', event => {
    if (event.key === null || event.key === pauseKey || event.key.startsWith(orderPrefix)) {
      showOrders(true);
    }
  });
}

function showFilters() {
  const groups = ['Popular', ...availableCategories()];
  if (category !== 'All' && !groups.includes(category)) openCategory('All');
  $('filters').replaceChildren();
  for (const group of new Set(groups)) {
    const button = document.createElement('button');
    button.className = 'button category-card';
    button.type = 'button';
    button.setAttribute('aria-label', `Browse ${group === 'All' ? 'all dishes' : group}`);
    const english = document.createElement('span');
    english.textContent = group;
    const chinese = document.createElement('span');
    chinese.className = 'customer-category-chinese';
    chinese.lang = 'zh-Hans';
    chinese.textContent = group === 'All' ? '全部菜品' : group === 'Popular' ? '热门菜品' :
      (Object.hasOwn(chineseCategories, group) ? chineseCategories[group] : '自定义类别');
    button.append(english, chinese);
    button.onclick = () => {
      selectedCategoryCard = button;
      $('search').value = '';
      openCategory(group, true);
    };
    $('filters').append(button);
  }
}

function updateCustomerMenu(updated) {
  const previous = lines();
  menu = updated;
  const available = new Set(menu.map(([id]) => id));
  for (const id of cart.keys()) {
    if (!available.has(id)) cart.delete(id);
  }
  showFilters();
  showMenu();
  showCart();
  const current = lines();
  if (previous.length !== current.length || previous.some(line =>
    !current.some(item => item.name === line.name && item.price === line.price && item.quantity === line.quantity)
  )) {
    if ($('dialog').open && $('dialog-title').textContent !== 'Order received') $('dialog').close();
    $('menu-update').textContent = 'The menu changed. Please review your cart.';
  }
}

if (!kitchen && $('menu')) {
  showFilters();
  $('back-categories').onclick = showCategories;
  $('search').oninput = () => {
    if (!$('search').value.trim() && category === 'All') showCategories();
    else openCategory(category);
  };
  $('dishes').onclick = event => {
    const button = event.target.closest('[data-add]');
    if (button) changeQuantity(button.dataset.add, 1);
  };
  $('cart-items').onclick = event => {
    const button = event.target.closest('[data-change]');
    if (button) changeQuantity(button.dataset.id, Number(button.dataset.change));
  };
  $('checkout').onclick = () => {
    $('dialog').showModal();
    requestCode();
  };
  $('close').onclick = () => $('dialog').close();
  $('dialog').onclose = () => {
    clearInterval(countdown);
    challenge = undefined;
  };
  window.addEventListener('storage', event => {
    if (event.key === pauseKey) showCart();
  });
  showMenu();
  showCart();
}

if ($('editable-menu') || (!kitchen && $('menu'))) {
  refreshSharedMenu();
  setInterval(refreshSharedMenu, 3000);
  window.addEventListener('focus', refreshSharedMenu);
}

let pickupEstimate;

function updatePickupTimer() {
  if ($('pickup-receipt').hidden) return;
  const seconds = Math.max(0, Math.ceil((pickupEstimate - Date.now()) / 1000));
  $('pickup-timer').textContent = seconds
    ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    : 'Estimated pickup time has arrived';
}

function showPickupStatus() {
  const requested = location.hash.slice(1);
  const number = requested || localStorage.getItem(latestPickupKey);
  const order = /^[A-Z0-9]{7}$/.test(number ?? '')
    ? JSON.parse(localStorage.getItem(orderPrefix + number)) : null;
  if (!order || (!requested && order.archived)) {
    $('pickup-receipt').hidden = true;
    $('pickup-message').textContent = requested ? 'Order unavailable' : 'No orders pending';
    $('pickup-description').textContent = requested
      ? 'Open this confirmation in the browser where you placed the order.'
      : 'Would you like to place a pickup order?';
    $('pickup-menu-link').textContent = 'Browse the menu';
    return;
  }
  $('pickup-receipt').hidden = false;
  $('pickup-message').textContent = 'Order #' + order.number;
  $('pickup-description').textContent = 'Estimated pickup around ' + time(order.pickup) + ' ET · Lambertville, NJ';
  const items = order.items.map(line => {
    const item = document.createElement('li');
    item.textContent = line.quantity + ' × ' + line.name;
    return item;
  });
  $('pickup-items').replaceChildren(...items);
  $('pickup-menu-link').textContent = 'Order again';
  pickupEstimate = order.pickup;
  updatePickupTimer();
}

if ($('pickup-status')) {
  showPickupStatus();
  setInterval(updatePickupTimer, 1000);
  window.addEventListener('hashchange', showPickupStatus);
  window.addEventListener('storage', showPickupStatus);
}
