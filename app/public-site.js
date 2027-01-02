/* ZIP 与 SSH 共用同一份公开快照。隐藏的内容只留在编辑工作区。 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { create, layoutName, layoutKey, fields, groups, lists, validLink, jobs, editions, gallery, usesPhoto } = require('./site/design');

function imagePaths(data) {
  return [
    data.hero.image, data.about.portrait, ...data.frames.map(f => f.image), ...data.notes.map(n => n.image),
    ...data.works.flatMap(w => [w.cover, ...w.gallery]),
    ...(data.design?.profile?.blocks.flatMap(b => b.items.map(row => row[8])) || []),
    ...Object.values(data.design?.extras || {}).flatMap(map => Object.values(map).map(item => item.image)),
  ].filter(Boolean);
}

function publicContent(content) {
  const data = structuredClone(content);
  const d = create(data.design);
  if (data.design) data.design = d;
  const hidden = new Set(d.hidden);
  const active = [layoutKey(d, false), layoutKey(d, true)];
  d.offsets = Object.fromEntries(Object.entries(d.offsets).filter(([key]) => active.includes(key)));
  const layout = layoutName(d);
  const extras = Object.fromEntries(Object.entries(d.extras[layout] || {}).filter(([,item]) =>
    !hidden.has(item.section) && (item.image || item.text.trim())));
  d.extras = Object.keys(extras).length ? {[layout]:extras} : {};
  // 职业主页和通用版式都替换图文首屏。图文版的信息卡仍使用 topRight 和 roll。
  if (d.profile || Object.hasOwn(editions, d.look)) {
    d.copy.prefix = d.copy.coords = d.copy.scroll = '';
  }
  if (d.profile) {
    data.hero.topRight = d.copy.roll = '';
    for (const [i, id] of ['stories', 'contact-sheet', 'about'].entries()) {
      if (hidden.has(id)) d.profile.blocks[i] = {title:'', intro:'', items:[]};
      for (const row of d.profile.blocks[i].items) {
        for (const k of [5,7]) if (!validLink(row[k])) row[k-1] = row[k] = '';
      }
    }
    if (hidden.has('contact')) data.site.city = '';
  }
  if (!usesPhoto(d)) data.hero.image = '';
  // 先移除草稿，再依据公开条目收集图片与位移。旧稿没有 draft，沿用公开状态。
  const publishable = entries => entries.filter(item => !item.draft);
  data.works = d.profile || hidden.has('stories') ? [] : publishable(data.works);
  if (d.profile || hidden.has('contact-sheet')) data.frames = [];
  data.notes = hidden.has('journal') ? [] : publishable(data.notes);
  for (const entry of [...data.works, ...data.notes]) delete entry.draft;
  for (const note of data.notes) {
    if (d.textNotes || note.hideImage) note.image = '';
  }
  if (d.profile || hidden.has('about')) {
    for (const key of Object.keys(data.about)) data.about[key] = '';
  }
  if (hidden.has('contact')) {
    data.contact = { lede: '' };
    data.site.email = data.site.wechat = data.site.booking = '';
    if (hidden.has('about')) data.site.city = '';
    d.copy.headerButton = '';
  }

  // 模板字段、导航、首屏跳转和动态列表也可能包含用户自己的文案。
  for (const id of hidden) d.copy['nav-' + id] = d.copy['sub-' + id] = '';
  if (hidden.has(d.primaryTarget)) d.copy.primary = '';
  if (hidden.has(d.secondaryTarget)) d.copy.secondary = '';
  if (hidden.size === d.order.length) d.copy.scroll = d.copy.menuTitle = d.copy.mark = '';
  for (const [group, [, id]] of Object.entries(groups)) {
    if ((d.profile && ['stories','sheet','about'].includes(group)) || hidden.has(id) || (group === 'form' && (!d.showForm || !data.site.email.trim()))) {
      for (const [key, , initial] of fields[group]) {
        if (initial !== null) d.copy[key] = '';
      }
    }
  }
  for (const [key, [group]] of Object.entries(lists)) {
    if ((d.profile && group === 'about') || hidden.has(groups[group][1])) d[key] = [];
  }
  // 与网页的 renderRows 和可选表单项保持一致。空白行不会显示列表。
  for (const key of ['services', 'history', 'clients']) {
    if (d.profile || !d[key].some(row => row.some(value => value.trim()))) {
      d.copy[key + 'Title'] = '';
      if (key === 'clients') d.copy.clientsNote = '';
    }
  }
  if (!d.copy.formPlace.trim()) d.copy.placeHint = '';
  if (!d.copy.formType.trim() || !d.copy.types.trim()) d.copy.formType = d.copy.types = '';
  // renderRows 按原行号匹配微调位置，清空无效链接时保留空位。
  d.links = d.links.map(row => validLink(row[1]) ? row : ['', '']);
  // 删稿、隐藏栏目或切换版式后，公开文件不带旧条目的编号和位移。
  const visible = new Set([...data.works.map(w => 'work.' + w.id), ...data.notes.map(n => 'note.' + n.id)]);
  for (const map of Object.values(d.offsets)) {
    for (const key of Object.keys(map)) {
      const [group, id] = key.split('.');
      if (hidden.has(group) || (group === 'extra' && !Object.hasOwn(extras,key)) ||
          (['work','note'].includes(group) && !visible.has(group + '.' + id))) delete map[key];
    }
  }
  return data;
}

// 搜索与社交分享可能不运行网页脚本，提前写入与网页一致的标题、简介。
function publicHtml(html, { site, hero }) {
  const escape = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const title = escape(site.seoTitle || site.name.trim());
  const description = escape(site.seoDescription || site.tagline || hero.lede || '');
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta (?:property="og:title"|property="og:description"|name="description") content=")[^"]*"/g,
      (_, start) => start + (start.includes('og:title') ? title : description) + '"');
}

// 编辑器可以随时换款，公开网页只有一种外观。保留原来的层叠顺序和共享的响应式规则。
function publishedStyles({theme = 'dark', look = 'auto', profile} = {}) {
  const active = look === 'auto' ? theme : look;
  const edition = Object.hasOwn(editions,active);
  const styles = new Set(['styles','custom','mobile','mobile-classic','mobile-profile','fonts/fonts',active]);
  if (profile || edition) styles.add('role-base');
  if (edition || ['folio','landscape','chronicle','tutor'].includes(active)) styles.add('editions');
  if (edition) {
    if (!profile) styles.add('looks-classic');
    const family = editions[active][3];
    styles.add('looks-' + family);
    if (family === 'nature' || gallery(active)) styles.add('looks-base');
    if (gallery(active)) styles.add('looks-art');
  }
  return styles;
}

async function withPublicSite(source, content, serialize, use) {
  const data = publicContent(content);
  let html = fs.readFileSync(path.join(source, 'index.html'), 'utf8');
  const files = new Set([
    '', 'assets', 'assets/images', 'fonts', 'design.js', 'main.js', 'favicon.svg',
    'assets/images/placeholder-cover.webp', 'assets/images/placeholder-gallery.webp',
    'roles.js', 'placement.js', 'fonts/OFL.txt', ...imagePaths(data),
  ]);
  if (Object.hasOwn(editions, data.design?.look)) {
    files.add('art');
    files.add('art/' + data.design.look + '.svg');
  }
  const styles = publishedStyles(data.design);
  html = html.replace(/<link\b[^>]*\bhref=["'](?:\.\/)?((?:fonts\/)?[\w-]+)\.css["'][^>]*>/gi, (tag, name) => {
    if (!styles.has(name)) return '';
    files.add(name + '.css');
    return tag;
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-public-'));
  try {
    // 不复制旧 content.js、无引用的图片、临时文件或其他工作区副本。
    fs.cpSync(source, dir, {
      recursive: true,
      filter(file) {
        const rel = path.relative(source, file).split(path.sep).join('/');
        return (files.has(rel) || /^fonts\/[\w-]+\.woff2$/.test(rel)) &&
          !fs.lstatSync(file).isSymbolicLink();
      },
    });
    // 职业示例只用于创建草稿，公开站点直接读取自己的数据。
    for (const name of jobs) html = html.replace(`<script src="${name}.js"></script>`, '');
    fs.writeFileSync(path.join(dir, 'index.html'), publicHtml(html, data));
    fs.writeFileSync(path.join(dir, 'content.js'), serialize(data));
    return await use(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { withPublicSite, imagePaths, publicContent };
