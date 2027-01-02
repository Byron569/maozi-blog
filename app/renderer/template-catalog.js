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
    riad:['建筑旅行、民宿与室内', 'photo work', '144657 f6efde', '几何拱门与青蓝花砖'],
    fjord:['北欧游记、风光摄影', 'photo write', '173b4b e3efed', '蓝灰群山、峡湾与红屋'],
    dune:['沙漠徒步、公路旅行', 'photo write', '532e2d f7dfbf', '沙色层叠山丘与驼队'],
    pagoda:['赏花游记、诗歌随笔', 'write photo', '512c38 f5c5ca', '淡粉花枝与塔影'],
    gondola:['城市速写、建筑手稿', 'work write', '193f49 f0c57d', '水城建筑与贡多拉'],
    beacon:['海边夜景、航行随笔', 'photo write', '0b273b 95dddf', '深色海面与暖黄灯光'],
    canopy:['鸟类摄影、自然插画', 'photo work', '184932 b1d98e', '大叶植物环绕热带飞鸟'],
    skyline:['都市夜拍、建筑作品', 'photo work', '211a43 9965b4', '紫色暮光与城市剪影'],
    savanna:['野生动物、非洲游记', 'photo write', '4a3224 f5bf5d', '金色草原、落日与长颈鹿'],
    library:['读书笔记、长篇随笔', 'write', '35281e eee3cb', '暖棕木色书架、层叠藏书'],
    porcelain:['陶艺、国风生活', 'photo work', '173a69 e8eff4', '白底靛蓝纹样与青花瓷'],
    atelier:['绘画创作、艺术随笔', 'work write', '243b48 f4ebda', '画架与艺术家的工作台'],
    cinema:['电影评论、胶片摄影', 'write photo', '241923 f3bf78', '暗红影院与亮金灯光'],
    bakery:['烘焙食谱、早餐日记', 'write photo', '593424 f6d3af', '奶油色调、烘烤面包'],
    botanic:['园艺观察、植物绘画', 'photo write', '284738 ebecda', '浅绿纸面与植物标本'],
    jazz:['现场音乐、乐评专栏', 'work write', '092246 f6bf55', '深蓝底、金色爵士乐器'],
    terrace:['城市生活、聚餐食记', 'photo write', '58253a fac89a', '暖红落日下的露天餐桌'],
    loom:['编织刺绣、手作展示', 'work photo', '513130 f3dcc5', '纺线纹理与拼布图案'],
    circuit:['开源软件、电子制作', 'work write', '091b2c 72f1df', '蓝黑主板与明亮荧光绿电路'],
    arcade:['游戏评测、模型收藏', 'write work', '372443 ffd34f', '黄色与紫色的复古游戏机'],
    velocity:['赛车运动、汽车摄影', 'photo work', '241f20 f2ebe0', '速度线与红色赛车'],
    summit:['滑雪登山、冬季旅行', 'photo write', '11334e d7eaf0', '冰蓝雪峰与滑雪身影'],
    voyager:['科幻创作、未来概念', 'work write', '161535 b493ee', '暗紫星海与未来空间站'],
    sonar:['水下摄影、海洋观察', 'photo write', '072c3a 68dace', '蓝绿色深海与探测器'],
    aero:['航空爱好、飞行游记', 'photo write', '204466 9ed2de', '复古飞机与蓝天云层'],
    rover:['机器人、太空探索', 'work write', '45251e e6a270', '赭红火星地面与探索车'],
    folio:['个人简历、长文阅读','write work','262724 f3f1ed','浅底窄栏，以文字为主'],
    chronicle:['工作经历、个人履历','work write','173831 e3ece8','绿墨纸张、档案照片与纵向时间线'],
    landscape:['风景摄影、户外经历','photo work','25332b e8ede4','宽幅照片与自然色调'],
  };
  const swatches = {agency:'171715 f0efe9', campus:'1c382f cce7da', engineer:'1a1917 eeece4', tutor:'173d32 f5f2e8'};
  for (const [id, row] of Object.entries(uses)) swatches[id] = row[2];
  const shared = Object.keys(editions);
  const classic = Object.keys(uses).filter(k => Object.hasOwn(themes,k) || Object.hasOwn(editions,k));
  function keys(theme, profile) {
    if (profile) return jobs.includes(theme) ? [theme,'folio','landscape','chronicle',...shared] : [];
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
