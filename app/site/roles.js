/* 职业模板用现有站点、导航、手记、联系和页脚，另有首屏信息卡与三个可编排的专属栏目。 */
(function () {
  'use strict';
  const ids = ['stories', 'contact-sheet', 'about'];
  const cover = 'assets/images/s4-b.webp';
  const picture = 'assets/images/placeholder-gallery.webp';
  function create(kind) {
    const r = window.BlogRoles[kind];
    const d = window.BlogDesign.create();
    d.theme = kind;
    d.profile = {
      panelTitle:r.panelTitle, panel:r.panel.join('\n'),
      blocks:r.blocks.map(b => ({
        title:b.title, intro:b.intro, items:b.items.map(row => Array.from({length:9}, (_,i) => row[i] || '')),
      })),
    };
    for (const key of Object.keys(window.BlogDesign.lists)) d[key] = [];
    for (const key of Object.keys(d.copy)) d.copy[key] = '';
    Object.assign(d.copy, {
      headerButton:r.secondary, primary:r.primary, secondary:r.secondary, menuTitle:'目录', mark:'',
      'nav-journal':'文章', 'sub-journal':'Blog', 'nav-contact':'联系', 'sub-contact':'Contact',
      journalTitle:'最近的文章', journalKicker:'BLOG', noteRead:'阅读全文', noteLabel:'文章', journalEmpty:'还没有发布文章。',
      contactKicker:'CONTACT', contactTitle:r.contactTitle, emailLabel:'电子邮箱', copyEmail:'复制邮箱',
      wechatLabel:'微信', copyAccount:'复制', cityLabel:'常驻', formTitle:'给我留言', formKicker:'MESSAGE',
      formName:'怎么称呼你', formEmail:'邮箱', nameHint:'你的名字', emailHint:'name@example.com',
      formType:'来信主题', types:kind === 'agency' ? '项目咨询\n品牌合作\n其他' : '交流想法\n合作邀请\n其他',
      formMessage:'留言', messageHint:'写下你想说的话…', submit:'生成邮件草稿', subject:'网站来信',
      formNote:'将打开你的邮件软件，也可以直接写信至', backTop:'回到顶部', rights:'保留所有权利',
    });
    r.blocks.forEach((b,i) => {
      d.copy['nav-'+ids[i]] = b.nav;
      d.copy['sub-'+ids[i]] = b.sub;
    });
    return {
      site: {name:r.name, brandEn:r.brand, tagline:r.role, seoTitle:r.name+' · '+r.title, seoDescription:r.lede,
        email:'hello@example.com', wechat:'', city:'', booking:'', copyright:r.name},
      hero: {image:cover, titleEn:r.titleEn, titleCn:r.titleCn, role:r.role, kicker:r.kicker, lede:r.lede, topRight:''},
      works:[], frames:[],
      about:{title:'关于我', portrait:picture, lead:'', body:'', signature:'', signatureEn:''},
      notes:r.notes.map((n,i) => ({id:'n'+(i+1), category:'', meta:'', quote:'', excerpt:'', body:'', ...n, image:picture, hideImage:true})),
      contact: {lede:r.contactLede}, design:d,
    };
  }

  function render({hero, design:d}, esc) {
    const {copy:c} = d;
    const p = d.profile || {panelTitle:hero.topRight, panel:c.roll};
    const text = (tag, cls, key, value) => `<${tag} class="${cls}" data-edit="${key}" ${value.trim() ? '' : 'hidden'}>${esc(value)}</${tag}>`;
    const action = (key,style,id) => !c[key] || d.hidden.includes(id) ? '' :
      `<a class="btn btn--${style}" href="#${id}" data-edit="${key}">${esc(c[key])} <span aria-hidden="true">↗</span></a>`;
    const top = document.getElementById('top');
    const withArt = window.BlogDesign.supportsArt(d);
    const coverMode = withArt ? d.coverMode : 'none';
    const hasPanel = p.panel.trim() || p.panelTitle.trim() || coverMode !== 'none';
    top.className = 'profile-hero';
    top.setAttribute('aria-labelledby','hero-title');
    top.innerHTML = `<div class="container">
      <div class="profile-intro">
        ${text('p','profile-kicker','hero.kicker',hero.kicker)}
        ${text('p','profile-role','hero.role',hero.role)}
        <h1 id="hero-title">${text('span','','hero.titleEn',hero.titleEn)}${text('em','','hero.titleCn',hero.titleCn)}</h1>
        ${text('p','profile-lede','hero.lede',hero.lede)}
        <div class="hero-actions">${action('primary','gold',d.primaryTarget)}${action('secondary','ghost',d.secondaryTarget)}</div>
      </div>
      ${d.look === 'landscape' ? `<img class="landscape-photo" data-edit="profileImage" src="${esc(hero.image)}" alt="">` : ''}
      <aside class="profile-panel" data-cover="${coverMode}" ${withArt ? 'data-edit="profileImage"' : ''} ${hasPanel ? '' : 'hidden'}>
        ${coverMode === 'art' ? `<div class="${d.look === 'auto' ? 'profile-art' : 'edition-art'}" data-edit="profileImage" aria-hidden="true"></div>` : ''}
        ${coverMode === 'photo' ? `<img class="profile-photo" src="${esc(hero.image)}" alt="">` : ''}
        ${text('h2','',d.profile ? 'profile.panelTitle' : 'hero.topRight',p.panelTitle)}
        <ol data-edit="${d.profile ? 'profile.panel' : 'roll'}" ${p.panel.trim() ? '' : 'hidden'}>${p.panel.split('\n').filter(s => s.trim()).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      </aside></div>`;
    const units = Array.from(hero.titleEn).reduce((sum, c) => sum + (/[\u2E80-\u9FFF\uFF00-\uFFEF]/u.test(c) ? 2 : 1), 0);
    top.querySelector('h1').style.setProperty('--title-units', Math.max(1, units));
    if (!d.profile) return;
    ids.forEach((id,i) => {
      const el = document.getElementById(id);
      el.className = 'profile-block';
      el.removeAttribute('aria-labelledby');
      el.setAttribute('aria-label', c['nav-'+id] || p.blocks[i].title);
      const b = p.blocks[i];
      el.innerHTML = `<div class="container"><header>${text('p','eyebrow','sub-'+id,c['sub-'+id])}
        ${text('h2','','block'+i+'.title',b.title)}
        ${text('p','profile-summary','block'+i+'.intro',b.intro)}</header>
        <div class="profile-list">${b.items.map((row,j) => {
          const [meta,title,desc,tags] = row;
          if (!row.some(x => x.trim())) return '';
          const links = [4,6].map(k => window.BlogDesign.validLink(row[k+1]) ?
            `<a href="${esc(row[k+1])}" target="_blank" rel="noopener noreferrer">${esc(row[k] || row[k+1])} ↗</a>` : '').join('');
          return `<article data-edit="block${i}.${j}">${row[8] ? `<img class="profile-cover" loading="lazy" src="${esc(row[8])}" alt="${esc(title)}">` : ''}<small ${meta?'':'hidden'}>${esc(meta)}</small>
            <h3 ${title?'':'hidden'}>${esc(title)}</h3><p ${desc?'':'hidden'}>${esc(desc)}</p>
            <div class="profile-tags" ${tags?'':'hidden'}>${tags.split(/[,，、]/).filter(x=>x.trim()).map(x=>`<span>${esc(x.trim())}</span>`).join('')}</div>
            <div class="profile-links" ${links?'':'hidden'}>${links}</div></article>`;
        }).join('')}</div></div>`;
    });
  }
  window.BlogProfiles = { ids, create, render };
})();
