/* 选款器和主进程共用同一份清单，职业模板只能选当前身份的专属版式。 */
(function (root) {
  'use strict';
  const common = typeof module === 'object' && module.exports;
  const { themes, editions, looks, jobs } = common ? require('../site/design') : root.BlogDesign;
  // 用途、筛选分组、两枚底色、默认封面。模型只看文字，配色留在本机。
  const uses = {
    paper:['日常随笔、读书笔记','write photo','213c32 eee8d9','米色纸张、倾斜相片与邮戳'],
    coast:['海边旅行、度假游记','photo write','124f6b a1d5db','左侧蓝色拱窗与海边小镇'],
    dark:['人像大片、风光摄影','photo work','181513 efe4d2','暗色全幅照片、金色小字'],
    diary:['成长日记、校园生活','write photo','302335 f6dfba','温暖手写感'],
    ink:['山水游记、诗词散文','write photo','182e29 d2ded6','右侧淡墨群山与红日'],
    bloom:['花艺、穿搭与生活美学','photo write','611b30 f7cacc','粉色花边、中间留白'],
    studio:['设计案例、视觉作品','work photo','131822 e5e6e9','大字排印、黑白对比'],
    stamp:['城市漫游、旅行手记','photo write','193f36 e3e4cc','左侧邮票与手写邮戳'],
    orbit:['乐评、复古影像','work write','301f19 f4e7ca','斜放的红色唱片封套'],
    citrus:['美食日记、周末小记','write photo','23442b f1d058','浅黄底、枝叶与果实'],
    plinth:['艺术作品、产品展示','work photo','362d25 e8d8c3','米白几何展台'],
    cutout:['插画、手工与创意','work','20251d ffca53','彩色剪纸环绕粗体标题'],
    lunar:['夜景、演出与影评','photo work','171815 f5ead6','暗色全景与金色满月'],
    gridpress:['个人专栏、深度长文','write work','67645c edebe4','居中报头、黑白线描'],
    blueprint:['建筑设计、工程笔记','work write','143862 dceaf9','蓝底网格与轴测建筑图'],
    regatta:['航海、运动与海岛摄影','photo write','193748 f2af55','横幅落日帆船、上方图文分栏'],
    espresso:['咖啡探店、慢生活','write photo','4d3128 efdfc4','左侧咖啡与格纹桌布'],
    aurora:['星空摄影、北欧游记','photo work','102434 65e4c6','夜空与极光倒影'],
    alpine:['登山露营、自然观察','photo write','20483f f3ce88','圆形雪山、松林和帐篷'],
    metro:['街头摄影、城市指南','photo work','22232c ff7051','彩色线路与列车插画'],
    matcha:['茶道、器物与东方生活','write photo','335341 c1d2ab','浅色留白、茶具和竹叶'],
    pixel:['游戏开发、像素插画','work write','302250 b396ed','居中粗体标题、粉紫像素风景'],
    sonata:['钢琴演奏、古典乐评','work write','291d22 e8d9c4','琴键封面、双线装帧'],
    cosmos:['天文科普、科学笔记','write work','201c4b e29569','带光环的行星与星空'],
    folio:['个人简历、长文阅读','write work','262724 f3f1ed','浅底窄栏，以文字为主'],
    landscape:['风景摄影、户外经历','photo work','25332b e8ede4','宽幅照片与自然色调'],
  };
  const swatches = {agency:'171715 f0efe9', campus:'1c382f cce7da', engineer:'1a1917 eeece4', tutor:'173d32 f5f2e8'};
  for (const [id, row] of Object.entries(uses)) swatches[id] = row[2];
  const shared = Object.keys(editions);
  const classic = Object.keys(uses).filter(k => Object.hasOwn(themes,k) || Object.hasOwn(editions,k));
  function keys(theme, profile) {
    if (profile) return jobs.includes(theme) ? [theme,'folio','landscape',...shared] : [];
    return Object.hasOwn(themes,theme) ? [...classic] : [];
  }
  function describe(id) {
    const theme = themes[id], look = looks[id];
    const role = jobs.includes(id) ? (common ? require('../site/' + id) : root.BlogRoles[id]) : null;
    return {
      id, name:theme?.[0] || look?.[0] || role.title,
      style:theme?.[1] || look?.[2] || role.tag, purpose:uses[id]?.[0] || role.tag,
      cover:uses[id]?.[3] || '职业信息卡与专属栏目',
    };
  }
  const api = {keys, uses, swatches, describe};
  if (common) module.exports = api;
  else root.TemplateCatalog = api;
})(globalThis);
