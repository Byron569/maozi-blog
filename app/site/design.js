/* 网页、编辑器和保存校验共用这一份定义。旧博客可以没有 design，清空文字与未设置是两回事。 */
(function (root) {
  'use strict';

  const themes = {
    dark: ['暗房电影', '沉浸摄影', '#c9a36b'],
    paper: ['纸上来信', '生活杂志', '#345749'],
    studio: ['大幅海报', '创意作品', '#635b45'],
    diary: ['微光手帐', '个人随笔', '#a64b29'],
  };
  const jobs = ['campus', 'engineer', 'agency', 'tutor'];
  // 所有身份共用这些版式。标题、缩略图和保存校验都使用同一份清单。
  // 名称、强调色、风格、所属样式文件。
  const editions = {
    ink:       ['墨色远山', '#a43d2d', '水墨 · 宣纸', 'nature'],
    coast:     ['海岸假日', '#b5482c', '南法 · 风景版画', 'nature'],
    orbit:     ['黑胶唱片', '#852837', '唱片 · 复古', 'form'],
    bloom:     ['花样年华', '#9d3048', '花卉 · 法式', 'print'],
    plinth:    ['静物展厅', '#816444', '砂岩 · 光影', 'form'],
    cutout:    ['剪纸游园', '#c03c1c', '拼贴 · 现代主义', 'scene'],
    gridpress: ['独立报刊', '#242321', '报纸 · 黑白', 'form'],
    stamp:     ['远方邮局', '#ad422d', '旅行 · 明信片', 'print'],
    lunar:     ['月下剧场', '#e0bb79', '夜幕 · 铜金', 'scene'],
    citrus:    ['柑橘果园', '#38633d', '柠檬 · 手绘', 'nature'],
    blueprint: ['城市蓝图', '#ffdc7d', '深蓝 · 建筑线稿', 'gallery'],
    regatta:   ['风帆日记', '#a3341a', '暖黄 · 海上日落', 'gallery'],
    espresso:  ['午后咖啡', '#994023', '暖棕 · 复古咖啡馆', 'gallery'],
    aurora:    ['极光之夜', '#7eefd1', '深色 · 北极光', 'gallery'],
    alpine:    ['林间营地', '#ffd282', '森林绿 · 山野徽章', 'gallery'],
    metro:     ['地铁漫步', '#c43017', '明快 · 都市交通图', 'gallery'],
    matcha:    ['青瓷茶室', '#915332', '淡绿 · 竹影留白', 'gallery'],
    pixel:     ['像素乐园', '#692f8a', '浅紫 · 复古游戏', 'gallery'],
    sonata:    ['琴键序曲', '#822d39', '酒红 · 古典乐谱', 'gallery'],
    cosmos:    ['行星漫游', '#ffbd8d', '深紫 · 复古太空', 'gallery'],
    riad:       ['蓝庭拱廊', '#a74728', '青蓝 · 摩洛哥庭院', 'atlas'],
    fjord:      ['峡湾晨雾', '#20566c', '雾蓝 · 峡湾木屋', 'atlas'],
    dune:       ['沙丘驼铃', '#9a381d', '赭橙 · 沙漠驼队', 'atlas'],
    pagoda:     ['樱下古塔', '#a93146', '浅粉 · 和风樱花', 'atlas'],
    gondola:    ['水城慢舟', '#91401f', '暖黄 · 威尼斯水彩', 'atlas'],
    beacon:     ['灯塔守望', '#ffcd79', '深蓝 · 灯塔海浪', 'atlas'],
    canopy:     ['雨林来客', '#9c3618', '草绿 · 热带花鸟', 'atlas'],
    skyline:    ['暮色天际线', '#ffada4', '紫夜 · 霓虹都市', 'atlas'],
    savanna:    ['草原落日', '#9a3a24', '琥珀 · 草原长颈鹿', 'atlas'],
    library:    ['藏书阁楼', '#b14e2e', '胡桃木 · 古典书房', 'culture'],
    porcelain:  ['青花小院', '#b43b2c', '青花 · 江南庭院', 'culture'],
    atelier:    ['画室午后', '#b44926', '油彩 · 画室静物', 'culture'],
    cinema:     ['银幕旧梦', '#f3bf78', '宽银幕 · 怀旧影城', 'culture'],
    bakery:     ['晨光面包房', '#a53b26', '手绘 · 法式烘焙', 'culture'],
    botanic:    ['植物手札', '#87521a', '标本 · 自然博物', 'culture'],
    jazz:       ['爵士蓝调', '#f6bf55', '爵士 · 蓝黑海报', 'culture'],
    terrace:    ['屋顶晚餐', '#983447', '日落 · 地中海', 'culture'],
    loom:       ['织物日记', '#92332b', '纺织 · 民艺拼布', 'culture'],
    circuit:    ['霓光电路', '#5fffd8', '芯片 · 荧光电路', 'lab'],
    arcade:     ['街机时光', '#92305e', '街机 · 波普漫画', 'lab'],
    velocity:   ['疾速赛道', '#c92324', '红色跑车 · 赛道', 'lab'],
    summit:     ['雪线滑行', '#b63c17', '滑雪 · 冰川版画', 'lab'],
    voyager:    ['星际航站', '#ffd3a2', '航站楼 · 科幻夜幕', 'lab'],
    sonar:      ['深海探测', '#7fe9e1', '探潜 · 海洋图鉴', 'lab'],
    aero:       ['晴空飞行', '#b93e24', '复古飞行 · 蓝天', 'lab'],
    rover:      ['火星漫游', '#a2381f', '火星车 · 探险日志', 'lab'],
  };
  const gallery = id => ['gallery','atlas','culture','lab'].includes(editions[id]?.[3]);
  const night = id => ['blueprint', 'aurora', 'alpine', 'cosmos', 'beacon', 'skyline', 'cinema', 'jazz', 'circuit', 'voyager', 'sonar'].includes(id);
  const looks = {auto:['专属版式'], ...editions,
    folio:['留白专栏','#755b43','单栏 · 阅读'], landscape:['山间来信','#576348','宽幅 · 风光'],
    chronicle:['年轮履历','#245f57','档案 · 时间线']};
  const supportsArt = d => Object.hasOwn(editions, d.look) || (d.look === 'auto' && Boolean(d.profile));
  const usesPhoto = d => supportsArt(d) ? d.coverMode === 'photo' : d.look !== 'folio';

  const sections = {
    stories: ['作品集', 'works'], 'contact-sheet': ['印相墙', 'frames'],
    about: ['关于我', 'about'], journal: ['博客手记', 'notes'], contact: ['联系', 'site'],
  };
  const groups = {
    nav: ['品牌与导航', 'top'], hero: ['首页首屏', 'top'], stories: ['作品集', 'stories'],
    sheet: ['印相墙', 'contact-sheet'], about: ['关于我', 'about'], journal: ['博客手记', 'journal'],
    contact: ['联系方式', 'contact'], form: ['邮件表单', 'contact'], footer: ['页脚', 'footer'],
  };

  // 键、中文名称、初始值、长度、输入框行数。带点的键沿用原内容文件的字段。
  const fields = {
    nav: [
      ['site.name', '站点名称', null, 30], ['site.brandEn', '品牌小字', null, 60],
      ['headerButton', '顶部按钮', '预约拍摄', 18], ['menuTitle', '手机目录标题', 'INDEX / 目录', 32],
      ['mark', '菜单与联系区水印', '光', 2],
      ['site.seoTitle', '浏览器标题', null, 120], ['site.seoDescription', '搜索描述', null, 300, 3],
    ],
    hero: [
      ['hero.titleEn', '标题一', null, 80], ['hero.titleCn', '标题二', null, 40],
      ['prefix', '主标题上方小字', 'BETWEEN', 40], ['hero.role', '身份介绍', null, 80],
      ['hero.lede', '个人简介', null, 400, 4], ['hero.kicker', '左上角小字', null, 80],
      ['hero.topRight', '右上角小字', null, 120],
      ['primary', '主按钮', '观看作品', 24], ['secondary', '副按钮', '预约拍摄', 24],
      ['roll', '底部信息（每行一项）', 'ROLL 07\nFRAME 26A\nISO 400', 120, 3],
      ['coords', '底部地点', 'SHANGHAI 31°13′N — PARIS 48°51′N', 100],
      ['scroll', '下滑提示', 'SCROLL TO ENTER', 42],
    ],
    stories: [
      ['storiesKicker', '栏目小字', 'SELECTED STORIES / 影像作品'], ['storiesTitle', '栏目标题', 'Stories,\ntold in light.', 120, 2],
      ['storiesIntro', '栏目介绍', '几组照片，几次在光里的短暂停留。\n从海边到荒原，从霓虹到一张脸的侧影。', 400, 3],
      ['storiesQuote', '结尾引语', '“摄影不是把世界带走，而是提醒自己：你曾经在这里，看见过。”', 240, 3],
      ['storiesUnit', '数量单位', 'STORIES', 20], ['storyLabel', '作品编号前缀', 'STORY', 24],
      ['storyRead', '阅读按钮', '阅读影像故事', 32], ['storyView', '封面悬停提示', 'VIEW STORY', 24],
      ['storyLocation', '地点标签', '地点', 16], ['storyYear', '年份标签', '年份', 16],
      ['storyFrames', '数量标签', '成片', 16], ['storyAuthor', '作者标签', '摄影', 16],
      ['storyCredits', '署名标题', 'CREDITS / 制作', 40], ['storiesEmpty', '没有作品时', '作品整理中，敬请期待。'],
    ],
    sheet: [
      ['sheetKicker', '栏目小字', 'CONTACT SHEET / 暗房印相'], ['sheetTitle', '栏目标题', '未被选中的，\n也都活着。', 120, 2],
      ['sheetIntro', '栏目介绍', '这些没有进入最终成片的片刻，不承担叙事，只负责证明：那一秒，光确实来过。', 400, 3],
      ['sheetHand', '手写落款', '暗房 · 2026 年春'], ['sheetHint', '看图提示', '点击任意一格，进入暗房 · CLICK A FRAME TO OPEN THE DARKROOM', 140],
      ['frameLabel', '图片上方小字', 'CONTACT', 32], ['frameNumber', '编号前缀', 'FRAME', 16],
      ['sheetEmpty', '没有图片时', '暗房印相整理中。'],
    ],
    about: [
      ['aboutKicker', '栏目小字', 'ABOUT — BEHIND THE EYE'], ['about.title', '自我介绍标题', null, 300, 2],
      ['about.lead', '导语', null, 400, 4], ['about.body', '正文', null, 3000, 7],
      ['about.signature', '签名', null, 40], ['about.signatureEn', '签名小字', null, 60],
      ['portraitMark', '肖像角标', 'PORTRAIT', 36], ['portraitCaption', '城市旁的图片说明', '肖像', 48],
      ['servicesTitle', '服务栏目标题', 'COMMISSIONS / 合作范围'], ['historyTitle', '经历栏目标题', 'EXHIBITIONS & HONOURS'],
      ['clientsTitle', '合作方标题', 'SELECTED CLIENTS'],
      ['clientsNote', '合作说明', '作品曾刊载于《折页》、MARGIN、FLOWERS 及多个独立摄影平台。\n所有人物、机构与奖项均为页面默认示例内容，可在发布前替换。', 400, 3],
    ],
    journal: [
      ['journalKicker', '栏目小字', 'FIELD NOTES / 影像手记'], ['journalTitle', '栏目标题', '在快门之外，\n写一点字。', 120, 2],
      ['journalIntro', '栏目介绍', '关于等待、曝光与慢下来的日常记录。\n有些话，照片没有替我说完。', 400, 3],
      ['noteRead', '阅读按钮', '阅读手记', 32], ['noteLabel', '阅读页顶部', 'FIELD NOTE / 影像手记'],
      ['noteEnd', '文章结尾', '— 完 —', 48], ['journalEmpty', '没有文章时', '手记整理中，敬请期待。'],
    ],
    contact: [
      ['contactKicker', '栏目小字', 'COMMISSIONS & COLLABORATION / 联系'],
      ['contactTitle', '栏目标题', "Let's make\nsomething that\nlingers.", 120, 3],
      ['site.booking', '当前状态', null, 120], ['contact.lede', '联系说明', null, 600, 4],
      ['site.email', '收信邮箱', null, 120], ['emailLabel', '邮箱上方小字', '写信给我 / EMAIL'],
      ['copyEmail', '邮箱复制按钮', '复制邮箱', 24],
      ['wechatLabel', '社交账号名称', '微信', 16], ['site.wechat', '社交账号', null, 60], ['copyAccount', '账号复制按钮', '复制', 24],
      ['cityLabel', '城市标签', '常驻', 16], ['site.city', '所在城市', null, 60], ['cityNote', '城市补充', '（可全球飞行）'],
    ],
    form: [
      ['formKicker', '表单左上角', 'COMMISSION INQUIRY'], ['formTitle', '表单右上角', '拍摄委托 · 2027'],
      ['formName', '姓名标签', '怎么称呼你', 32], ['nameHint', '姓名提示', '你的名字'],
      ['formEmail', '邮箱标签', '邮箱', 32], ['emailHint', '邮箱提示', 'name@example.com'],
      ['formType', '分类标签', '拍摄类型', 32],
      ['types', '分类选项（每行一项）', '编辑大片 / Editorial\n品牌影像 / Brand\n个人肖像 / Portrait\n纪实专题 / Documentary\n展览与其他 / Exhibition', 600, 5],
      ['formPlace', '补充信息标签', '城市与大致时间', 32], ['placeHint', '补充信息提示', '例如：杭州，2027 年 4 月'],
      ['formMessage', '留言标签', '想拍下什么？', 48],
      ['messageHint', '留言提示', '可以是一个故事、一种情绪、一组想合作的人，或者只是最近反复出现在脑海里的一个画面……', 260, 3],
      ['submit', '提交按钮', '生成邮件委托', 32], ['subject', '邮件主题前缀', '拍摄委托'],
      ['formNote', '按钮下的说明', '提交后会唤起你的邮件客户端，内容不会被本网站保存。也可以直接写信至', 260, 3],
    ],
    footer: [
      ['site.tagline', '页脚标语', null, 80], ['mottoEnd', '标语第二行', '拍下那些停留得久一点的东西。', 140],
      ['issue', '栏目概述', '摄影作品 · 暗房印相 · 影像手记', 120], ['backTop', '回到顶部按钮', '回到顶部', 24],
      ['site.copyright', '版权署名', null, 60], ['rights', '版权说明', '保留所有权利'],
      ['disclaimer', '页脚说明', '使用页屿制作', 260, 2],
      ['clockLabel', '时钟旁的文字（北京时间）', '北京时间', 42],
    ],
  };
  const naming = {
    stories: ['作品', 'Stories'], 'contact-sheet': ['印相', 'Contact Sheet'], about: ['关于', 'About'],
    journal: ['手记', 'Journal'], contact: ['联系', 'Contact'],
  };
  for (const [id, [name, english]] of Object.entries(naming)) {
    fields.nav.push(['nav-' + id, name + ' · 导航名称', name, 16], ['sub-' + id, name + ' · 导航小字', english, 24]);
  }

  // 各列表独立增删、排序。字段顺序也是网页上的阅读顺序。
  const lists = {
    stats: ['about', '数字名片', ['数值', '含义'], [
      ['09', '年独立实践'], ['23', '座到访城市'], ['46', '个影像故事'], ['03', '场展览与联展'],
    ]],
    services: ['about', '服务与技能', ['标题', '小字', '说明'], [
      ['编辑大片', 'Editorial', '时尚、文化与生活方式媒体的大片与封面故事，从概念到成片全流程。'],
      ['品牌影像', 'Brand', '为品牌建立可持续使用的影像语言，包括年度拍摄、人物故事与视觉手册。'],
      ['纪实专题', 'Documentary', '长期的个人或机构专题，从前期调研、现场拍摄到编辑与成书。'],
      ['展览与出版', 'Exhibition', '展览策划、暗房手工输出、限量版画与摄影书编辑。'],
    ]],
    history: ['about', '经历与荣誉', ['时间', '标题', '说明'], [
      ['2026', '「潮汐之间」个展', '杭州 · MARGIN SPACE'], ['2025', '「夜行标本」三人展', '上海 · ATELIER 11'],
      ['2025', 'NORTH LIGHT Photo Prize · Finalist', 'Portrait Series · Between Tides'],
      ['2024', '「她的侧影」群展', '东京 · GALLERY 72'], ['2023', '「南方来信」摄影书出版', '独立出版 · 首印 500 册'],
    ]],
    clients: ['about', '合作方', ['名称', '说明'], [
      ['《折页》杂志', 'FOLD MAGAZINE'], ['MARGIN', '独立文化志'], ['FLOWERS', '时装与生活方式'],
      ['坏天气乐队', 'BAD WEATHER'], ['浮岚 FULAN', '气味工作室'], ['白昼工作室', 'DAYLIGHT STUDIO'],
    ]],
    details: ['contact', '其他联系信息', ['名称', '内容', '补充'], [
      ['回复', '三个工作日内', '通常更快'], ['代理', 'MARGIN ARTISTS', '（中国区）'],
    ]],
    links: ['contact', '社交与友情链接', ['名称', '网址（https://…）'], []],
  };

  // 带路径的输入框同时定义编辑器和主进程的长度限制。
  const definitions = Object.values(fields).flat();
  const limits = {
    work: { title:40, titleEn:60, category:80, location:40, year:20, frames:20, excerpt:300, story:5000, quote:200, credit:400 },
    frame: { caption:60, location:40, meta:80 },
    note: { category:40, title:40, meta:80, excerpt:300, body:5000, quote:200 },
  };
  const ids = Object.keys(sections);
  const defaults = {
    theme: 'dark', look:'auto', coverMode:'art', accent: '', font: 'auto', order: ids, hidden: [],
    primaryTarget: 'stories', secondaryTarget: 'contact', showForm: true, motion: true, textNotes: false,
    copy: {}, offsets: {}, extras: {},
  };
  for (const [key, , value, max] of definitions) {
    if (value !== null) defaults.copy[key] = value;
    else {
      const [section, name] = key.split('.');
      (limits[section] ??= {})[name] = max;
    }
  }
  const options = Object.keys(defaults).filter(key => key !== 'copy').concat('profile');
  const copyKeys = Object.keys(defaults.copy);
  for (const [key, [, , , rows]] of Object.entries(lists)) defaults[key] = rows;

  // 仅复制缺失的默认列表，保留草稿已有的可编辑数组，避免每次键入都序列化整份默认内容。
  function create(input) {
    const result = {...defaults, order:[...ids], hidden:[], offsets:{}, extras:{}, copy:{...defaults.copy}};
    for (const key of options) if (input?.[key] !== undefined) result[key] = input[key];
    for (const key of copyKeys) if (typeof input?.copy?.[key] === 'string') result.copy[key] = input.copy[key];
    for (const key of Object.keys(lists)) result[key] = input?.[key] === undefined ? defaults[key].map(row => [...row]) : input[key];
    return result;
  }

  const validLink = (s) => {
    try { return /^https?:\/\//i.test(s) && Boolean(new URL(s).hostname); } catch { return false; }
  };

  const layoutName = d => d.look === 'auto' ? d.theme : d.look;
  const layoutKey = (d, mobile) => layoutName(d) + (mobile ? '-mobile' : '-desktop');
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  // 只保存手动改动。没有外观覆盖时仍写成原来的 [x,y]，模板样式可自然继承。
  const appearance = {scale:100, turn:0, opacity:100, layer:0, font:'auto', color:'', bold:false};
  const between = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const validStyle = {
    scale:v => between(v,25,300), turn:v => between(v,-180,180), opacity:v => between(v,10,100),
    layer:v => between(v,0,20), font:v => ['serif','sans','hand'].includes(v),
    color:v => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v), bold:v => v === true,
  };
  function patchPosition([x,y,style], patch) {
    const next = {...style, ...patch};
    for (const k of Object.keys(next)) if (next[k] === appearance[k] || next[k] == null) delete next[k];
    return Object.keys(next).length ? [x,y,next] : [x,y];
  }
  const validPosition = xy => Array.isArray(xy) && between(xy[0],-2000,2000) && between(xy[1],-2000,2000) &&
    (xy.length === 2 || (xy.length === 3 && record(xy[2]) && Object.keys(xy[2]).length > 0 &&
      Object.entries(xy[2]).every(([k,v]) => Object.hasOwn(validStyle,k) && validStyle[k](v))));
  const validTarget = key => typeof key === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]{0,95}$/.test(key) && !Object.hasOwn(Object.prototype,key);
  const themeKeys = [...Object.keys(themes), ...jobs];
  const layouts = new Set([...Object.keys(looks), ...themeKeys].flatMap(id => [id+'-desktop', id+'-mobile']));
  const extraLimit = 40;
  const validExtras = value => record(value) && Object.entries(value).every(([layout,map]) =>
    layouts.has(layout+'-desktop') && record(map) && Object.keys(map).length <= extraLimit &&
    Object.entries(map).every(([key,item]) => /^extra\.[a-z0-9-]{1,40}$/.test(key) && record(item) &&
      Object.keys(item).every(k => ['section','text','image'].includes(k)) &&
      ['top',...ids,'footer'].includes(item.section) && typeof item.text === 'string' && item.text.length <= 300 &&
      (item.image === undefined || (typeof item.image === 'string' && /^assets\/images\/[a-z0-9][a-z0-9-]*\.(webp|png|jpe?g)$/.test(item.image)))));
  const validOffsets = value => record(value) && Object.entries(value).every(([key,map]) =>
    layouts.has(key) && record(map) && Object.keys(map).length <= 2048 &&
    Object.entries(map).every(([target,xy]) => validTarget(target) && validPosition(xy)));
  const idsOnly = v => Array.isArray(v) && v.every(id => ids.includes(id)) && new Set(v).size === v.length;

  function problem(input) {
    if (input === undefined) return '';
    if (!record(input)) return '外观设置格式不正确。';
    const d = { ...defaults, ...input };
    if (!validOffsets(d.offsets)) return '请检查元素位置和样式，X 和 Y 必须是 ±2000 以内的整数。';
    if (!validExtras(d.extras)) return '请检查自由添加的文字、图片和所属栏目。';
    if (!idsOnly(d.order) || d.order.length !== ids.length || !idsOnly(d.hidden)) return '栏目顺序或显示设置无效。';
    if (![d.primaryTarget, d.secondaryTarget].every(id => ids.includes(id))) return '首屏按钮的目标栏目无效。';
    if (typeof d.look !== 'string' || !Object.hasOwn(looks, d.look) || (!jobs.includes(d.theme) && d.look !== 'auto' && !Object.hasOwn(editions, d.look))) return '未识别的版式。';
    if (!['art','photo','none'].includes(d.coverMode)) return '未识别的首屏配图设置。';
    if (jobs.includes(d.theme)) {
      const p = d.profile;
      const str = (v,max) => typeof v === 'string' && v.length <= max;
      if (!p || !str(p.panelTitle,80) || !str(p.panel,1200) || !Array.isArray(p.blocks) || p.blocks.length !== 3 ||
          !p.blocks.every(b => b && str(b.title,120) && str(b.intro,500) && Array.isArray(b.items) && b.items.length <= 36 &&
            b.items.every(row => Array.isArray(row) && row.length === 9 && row.every(value => str(value,1000)) &&
              (!row[8] || /^assets\/images\/[a-z0-9][a-z0-9-]*\.(webp|png|jpe?g)$/.test(row[8]))))) return '请检查职业模板中的栏目、条目和文字长度。';
    } else if (d.profile !== undefined) return '当前外观与栏目不匹配。';
    if (!themeKeys.includes(d.theme) || !['auto', 'serif', 'sans', 'hand'].includes(d.font) ||
        typeof d.accent !== 'string' || (d.accent !== '' && !/^#[a-f0-9]{6}$/i.test(d.accent)) ||
        ![d.showForm, d.motion, d.textNotes].every(v => typeof v === 'boolean')) return '模板、配色或排版设置无效。';
    if (input.copy !== undefined && !record(input.copy)) return '网页文字格式不正确。';
    for (const [key, label, initial, max = 80] of definitions) {
      if (initial === null || input.copy?.[key] === undefined) continue;
      if (typeof input.copy[key] !== 'string' || input.copy[key].length > max) return '请检查「' + label + '」的格式和字数。';
    }
    for (const [key, [, label, cols]] of Object.entries(lists)) {
      if (!Array.isArray(d[key]) || d[key].length > 30 || !d[key].every(row =>
        Array.isArray(row) && row.length === cols.length && row.every(s => typeof s === 'string' && s.length <= 300)
      )) return '请检查「' + label + '」里的内容。';
    }
    return '';
  }

  const api = { gallery, night, layoutName, layoutKey, appearance, patchPosition, extraLimit, validPosition, validTarget, limits, themes, jobs, editions, looks, supportsArt, usesPhoto, sections, fields, groups, lists, create, problem, validLink };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.BlogDesign = api;
    root.document?.documentElement.classList.replace('no-js', 'js');
  }
})(globalThis);
