/* 关中漫游册 · 2027.3 版关中平原主题卡权益数据（按 2026-12-18 签约资源整理，100 项年卡权益 + 12 处免费开放景点）
 * 景区名单、价格、次数、预约与节假日规则以「畅游西安 / 陕西旅游年票」官方小程序为准；
 * 免费开放景点为年卡之外的参考清单，开放、预约与收费项目以景区官方公告为准。
 */
(function (root, factory) {
  var data = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root) root.CARD_DATA = data;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var meta = {
    name: '关中平原主题卡',
    brand: '畅游年卡',
    edition: '2027',
    operator: '西安旅游集团 · 畅游西安',
    cardPrice: 200,
    facePrice: 238,
    validDays: 365,
    totalCount: 100,
    citiesCount: 10,
    catalogVersion: '2027.3',
    compiledAt: '2026-12-18',
    checkedAt: '2026-12-18',
    source: '按 2026-12-18 签约资源整理的 2027 版权益目录（100 项）',
    sourceUrl: 'https://www.029-china.com.cn/nianpiao/changyou-guanzhongpingyuan/',
    disclaimer: '本册不是官方应用，不提供购卡、预约或核销。目录按最新签约资源整理为 100 项；景区名单、价格、次数、预约及节假日规则请以「畅游西安 / 陕西旅游年票」官方小程序实时展示为准。'
  };

  var cities = [
    { name: '西安', note: '城墙内外，皆是长安' },
    { name: '咸阳', note: '秦汉旧都，渭水绕城' },
    { name: '渭南', note: '韩城古韵，华山余脉' },
    { name: '商洛', note: '秦岭深处，山水清嘉' },
    { name: '铜川', note: '药王故里，照金丹霞' },
    { name: '安康', note: '秦巴汉水，溪谷悠然' },
    { name: '汉中', note: '汉家发祥，秦巴秘境' },
    { name: '延安', note: '黄土高原，峡谷森林' },
    { name: '运城', note: '黄河东岸，古建宝库' },
    { name: '十堰', note: '汉水郧山，秦巴门户' }
  ];

  // 编号 1–100 严格按 2026-12-18「签约资源」截图顺序排列。
  var attractions = [
    { id: 1, name: '武当山风景区（新）', shortName: '武当山', city: '十堰', area: '丹江口市', grade: '5A', category: '自然山水', tags: ['道教名山', '世界遗产', '登山', '索道'], gatePrice: 240, cardPrice: 120, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '道教名山与世界遗产，免门票入园；景交车、索道、金顶费用需自理。', aliases: ['武当山', '丹江口'], bestMonths: [4, 5, 9, 10] },
    { id: 2, name: '金丝峡折扣票', shortName: '金丝峡', city: '商洛', area: '商南县', grade: '5A', category: '自然山水', tags: ['峡谷', '瀑布', '避暑'], gatePrice: 100, cardPrice: 50, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '秦岭东南的峡谷奇观，栈道沿溪穿行，瀑布与碧潭一路相伴。', aliases: ['金丝峡', '金丝大峡谷'], bestMonths: [6, 7, 8] },
    { id: 3, name: '西安城墙折扣票', shortName: '西安城墙', city: '西安', area: '碑林区', grade: '5A', category: '历史人文', tags: ['地标', '骑行', '夜游'], gatePrice: 60, cardPrice: 30, limit: 1, rule: '全年不限', reservationDays: 1, blurb: '在六百余年的城垣上骑车绕行，把长安的晨昏收进眼底。', aliases: ['城墙', '永宁门'], bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 4, name: '大唐芙蓉园折扣票', shortName: '大唐芙蓉园', city: '西安', area: '曲江新区', grade: '5A', category: '历史人文', tags: ['园林', '夜游', '演出'], gatePrice: 120, cardPrice: 60, limit: 1, rule: '全年不限', reservationDays: 1, blurb: '紫云楼前看盛唐气象，傍晚入园，白日与灯火一并收下。', aliases: ['芙蓉园'], bestMonths: [1, 2, 3, 4, 5, 12] },
    { id: 5, name: '西安秦岭野生动物园', shortName: '秦岭野生动物园', city: '西安', area: '长安区', grade: '4A', category: '亲子乐园', tags: ['动物', '亲子', '车行区'], gatePrice: 80, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '秦岭脚下的动物王国，车行区与步行区各有各的热闹。', aliases: ['野生动物园'], bestMonths: [4, 5, 9, 10] },
    { id: 6, name: '翠华山国家地质公园', shortName: '翠华山', city: '西安', area: '长安区', grade: '4A', category: '自然山水', tags: ['登山', '地质奇观', '天池'], gatePrice: 40, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '山崩奇观与天池同框，西安人周末进山的经典一站。', aliases: ['太乙宫'], bestMonths: [4, 5, 9, 10] },
    { id: 7, name: '太平国家森林公园', shortName: '太平国家森林公园', city: '西安', area: '鄠邑区', grade: '4A', category: '自然山水', tags: ['瀑布', '森林', '避暑'], gatePrice: 40, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 1, blurb: '沿溪而上，瀑布成群，夏天格外凉快。', aliases: ['太平峪'], bestMonths: [6, 7, 8] },
    { id: 8, name: '终南山·南五台', shortName: '南五台', city: '西安', area: '长安区', grade: '4A', category: '自然山水', tags: ['登山', '古刹', '云海'], gatePrice: 25, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 1, blurb: '终南名山，峰顶古刹与云海相映。', aliases: ['终南山'], bestMonths: [4, 5, 9, 10] },
    { id: 9, name: '朱雀国家森林公园', shortName: '朱雀国家森林公园', city: '西安', area: '鄠邑区', grade: '4A', category: '自然山水', tags: ['森林', '避暑', '登山'], gatePrice: 25, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '秦岭深处的森林氧吧，秋看彩林，夏避酷暑。', aliases: ['朱雀森林公园'], bestMonths: [6, 7, 8, 9, 10] },
    { id: 10, name: '西安城市观光车', shortName: '城市观光车', city: '西安', area: '市区流动', grade: 'A', category: '休闲度假', tags: ['观光', '亲子', '城市'], gatePrice: 50, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '坐车串起西安地标，适合第一次来或带长辈慢慢看城。', aliases: ['观光巴士'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 11, name: '西安幻太奇海洋馆', shortName: '幻太奇海洋馆', city: '西安', area: '莲湖区', grade: 'A', category: '亲子乐园', tags: ['海洋', '室内', '亲子'], gatePrice: 60, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '太奥广场里的室内海洋馆，雨天遛娃的稳妥选择。', aliases: ['太奥', '海洋馆'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 12, name: '驼铃传奇', shortName: '驼铃传奇', city: '西安', area: '灞桥区 · 浐灞', grade: '—', category: '演艺演出', tags: ['实景演艺', '丝路', '会跑的舞台'], gatePrice: 268, cardPrice: 100, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '会跑的实景演艺，跟着驼队重走丝路。', aliases: ['华夏文旅'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 13, name: '千古情', shortName: '千古情', city: '西安', area: '灞桥区 · 浐灞', grade: '—', category: '演艺演出', tags: ['大型歌舞', '穿越', '亲子'], gatePrice: 298, cardPrice: 100, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '一场浓缩周秦汉唐的舞台大秀，视觉场面很足。', aliases: ['宋城', '西安千古情'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 14, name: '永生的军团', shortName: '永生的军团', city: '西安', area: '临潼区 · 秦皇大剧院', grade: '—', category: '演艺演出', tags: ['秦文化', '史诗', '室内'], gatePrice: 238, cardPrice: 100, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '以秦军团为题的沉浸式史诗演出，金戈铁马扑面而来。', aliases: ['兵马俑', '秦皇大剧院'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 15, name: '古城烽火', shortName: '古城烽火', city: '西安', area: '灞桥区 · 浐灞', grade: '—', category: '演艺演出', tags: ['实景演艺', '战争', '民国'], gatePrice: 209, cardPrice: 90, limit: 3, rule: '全年不限', reservationDays: 2, blurb: '城墙与炮火之间的热血故事，需提前两天留意预约。', aliases: ['华夏文旅'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 16, name: '西影电影博物馆', shortName: '西影电影博物馆', city: '西安', area: '雁塔区', grade: '3A', category: '博物馆', tags: ['电影', '工业风', '拍照'], gatePrice: 120, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 1, blurb: '老胶片、老爷车与放映机，西影厂的光影记忆。', aliases: ['西影厂'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 17, name: '秦岭天竺山景区', shortName: '天竺山', city: '商洛', area: '山阳县', grade: '4A', category: '自然山水', tags: ['登山', '云海', '索道'], gatePrice: 80, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '秦岭东南的险峰奇石，天气好时云海壮阔。', aliases: ['天竺山'], bestMonths: [4, 5, 9, 10] },
    { id: 18, name: '少华山国家森林公园', shortName: '少华山', city: '渭南', area: '华州区', grade: '4A', category: '自然山水', tags: ['玻璃栈道', '登山', '红叶'], gatePrice: 60, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '奇峰栈道与秋日红叶，离西安不远。', aliases: ['少华山'], bestMonths: [9, 10, 11] },
    { id: 19, name: '郑国渠', shortName: '郑国渠', city: '咸阳', area: '泾阳县', grade: '4A', category: '历史人文', tags: ['古代水利', '峡谷', '研学'], gatePrice: 70, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '两千多年前的古代水利工程，峡谷碧水也好看。', aliases: ['郑国渠旅游风景区'], bestMonths: [4, 5, 9, 10] },
    { id: 20, name: '白鹿原影视城《二虎守长安》', shortName: '二虎守长安', city: '西安', area: '蓝田县', grade: '4A', category: '演艺演出', tags: ['实景演艺', '民国', '亲子'], gatePrice: 108, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '在白鹿原上重回老西安，枪炮声里看一场守城故事。', aliases: ['白鹿原', '二虎守长安'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 21, name: '鹳雀楼', shortName: '鹳雀楼', city: '运城', area: '永济市', grade: '4A', category: '历史人文', tags: ['名楼', '黄河', '诗词'], gatePrice: 45, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 1, blurb: '白日依山尽，黄河入海流。登楼远眺，诗里的画面就在眼前。', aliases: ['永济'], bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 22, name: '九龙瀑大峡谷', shortName: '九龙瀑', city: '十堰', area: '郧阳区', grade: '4A', category: '自然山水', tags: ['瀑布', '峡谷', '亲水'], gatePrice: 70, cardPrice: 0, limit: 3, rule: '五一、十一不可用', reservationDays: 0, blurb: '瀑布沿峡谷层层跌落，是郧阳山里最有气势的一段水景。', aliases: ['九龙瀑'], bestMonths: [6, 7, 8, 9] },
    { id: 23, name: '秦岭国家植物园', shortName: '秦岭国家植物园', city: '西安', area: '周至县', grade: '4A', category: '自然山水', tags: ['植物', '赏花', '亲子'], gatePrice: 65, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '四季各有花事，边走边认植物，适合慢慢逛一整天。', aliases: ['植物园'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 24, name: '际华冰雪·西安冰雪中心', shortName: '际华冰雪中心', city: '咸阳', area: '渭城区 · 西咸新区秦汉新城', grade: 'A', category: '冰雪运动', tags: ['滑雪', '滑冰', '室内'], gatePrice: 158, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '四季开放的室内冰雪中心，滑雪、滑冰一次安排。', aliases: ['际华园', '西安冰雪中心', '滑雪'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 25, name: '大唐西市博物馆', shortName: '大唐西市博物馆', city: '西安', area: '莲湖区', grade: '4A', category: '博物馆', tags: ['丝路', '遗址', '研学'], gatePrice: 60, cardPrice: 0, limit: 3, rule: '周一闭馆不可用', reservationDays: 0, blurb: '建在唐长安西市遗址上的博物馆，丝路商旅的故事从这里展开。', aliases: ['西市'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 26, name: '秦岭昆虫博物馆', shortName: '秦岭昆虫博物馆', city: '西安', area: '灞桥区 · 浐灞', grade: 'A', category: '博物馆', tags: ['昆虫', '自然', '亲子'], gatePrice: 59, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 1, blurb: '长安云里的昆虫世界，标本与互动展项让小朋友看得停不下来。', aliases: ['长安云'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 27, name: '终南山秦楚古道', shortName: '秦楚古道', city: '商洛', area: '柞水县', grade: '3A', category: '历史人文', tags: ['古道', '徒步', '登山'], gatePrice: 65, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 1, blurb: '沿老古道穿过秦岭，脚下是历史，抬头是层叠山色。', aliases: ['秦楚古道'], bestMonths: [4, 5, 9, 10] },
    { id: 28, name: '汉城湖大风阁博物馆', shortName: '汉城湖大风阁', city: '西安', area: '未央区', grade: '4A', category: '博物馆', tags: ['汉文化', '登阁', '湖景'], gatePrice: 45, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '登大风阁望汉城湖水，把西汉三百年风云收进一座楼里。', aliases: ['汉城湖', '大风阁'], bestMonths: [4, 5, 9, 10] },
    { id: 29, name: '塔云山景区', shortName: '塔云山', city: '商洛', area: '镇安县', grade: '4A', category: '自然山水', tags: ['险峰', '道观', '云海'], gatePrice: 70, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '绝顶道观立于孤峰之上，山风起时像悬在云里。', aliases: ['塔云山'], bestMonths: [4, 5, 9, 10] },
    { id: 30, name: '关公故里文化旅游景区', shortName: '关公故里', city: '运城', area: '盐湖区', grade: '4A', category: '历史人文', tags: ['关公文化', '古建', '研学'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '春节、五一、十一不可用', reservationDays: 1, blurb: '到解州寻关公旧里，看规制完整的关帝祖庙建筑群。', aliases: ['解州', '关帝庙'], bestMonths: [4, 5, 9, 10] },
    { id: 31, name: '药王山景区', shortName: '药王山', city: '铜川', area: '耀州区', grade: '4A', category: '历史人文', tags: ['药王文化', '石刻', '登山'], gatePrice: 70, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '孙思邈隐居之地，碑刻与古建掩在山林之间。', aliases: ['药王山'], bestMonths: [4, 5, 9, 10] },
    { id: 32, name: '茂陵博物馆', shortName: '茂陵博物馆', city: '咸阳', area: '兴平市', grade: '4A', category: '博物馆', tags: ['汉陵', '石刻', '历史'], gatePrice: 55, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '汉武帝茂陵与霍去病墓石刻，沉甸甸的西汉气象。', aliases: ['茂陵', '霍去病墓'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 33, name: '终南山古楼观历史文化景区', shortName: '古楼观', city: '西安', area: '周至县', grade: '4A', category: '历史人文', tags: ['道文化', '古建', '研学'], gatePrice: 40, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '“终南楼观”是道文化的重要源头，古柏与殿宇都很安静。', aliases: ['楼观台', '楼观'], bestMonths: [4, 5, 9, 10] },
    { id: 34, name: '昭陵陵山景区', shortName: '昭陵', city: '咸阳', area: '礼泉县', grade: '4A', category: '历史人文', tags: ['唐陵', '历史', '登山'], gatePrice: 20, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '唐太宗与长孙皇后合葬的九嵕山，登高可见关中平野。', aliases: ['昭陵', '九嵕山'], bestMonths: [4, 5, 9, 10] },
    { id: 35, name: '司马迁祠景区', shortName: '司马迁祠', city: '渭南', area: '韩城市', grade: '4A', category: '历史人文', tags: ['史记', '古建', '研学'], gatePrice: 80, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '芝川镇的高岗上，祠墓与古道一同守着太史公的风骨。', aliases: ['司马迁祠'], bestMonths: [4, 5, 9, 10] },
    { id: 36, name: '秦岭江山景区', shortName: '秦岭江山', city: '商洛', area: '商州区', grade: '4A', category: '自然山水', tags: ['峡谷', '登山', '避暑'], gatePrice: 60, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '峡谷、飞瀑与原始森林连成一线，商州人的避暑后山。', aliases: ['江山景区'], bestMonths: [6, 7, 8] },
    { id: 37, name: '李家大院', shortName: '李家大院', city: '运城', area: '万荣县', grade: '4A', category: '历史人文', tags: ['晋商', '古建', '民居'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '春节、五一、十一不可用', reservationDays: 1, blurb: '晋南民居的集大成者，砖木石雕里藏着晋商家族的兴衰。', aliases: ['万荣'], bestMonths: [4, 5, 9, 10] },
    { id: 38, name: '韩城市党家村', shortName: '党家村', city: '渭南', area: '韩城市', grade: '4A', category: '历史人文', tags: ['古村落', '民居', '研学'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '泌水河谷里的明清古村落，四合院与门楣题字保存完好。', aliases: ['党家村'], bestMonths: [4, 5, 9, 10] },
    { id: 39, name: '丹江漂流景区', shortName: '丹江漂流', city: '商洛', area: '丹凤县', grade: '4A', category: '自然山水', tags: ['漂流', '亲水', '夏日'], gatePrice: 100, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '顺丹江而下，两岸青山夹水，是陕南夏天最畅快的一段。', aliases: ['丹江漂流'], bestMonths: [6, 7, 8, 9] },
    { id: 40, name: '梁带村芮国遗址博物馆', shortName: '梁带村芮国遗址博物馆', city: '渭南', area: '韩城市', grade: '4A', category: '博物馆', tags: ['考古', '青铜器', '研学'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '两周之际的芮国墓葬群，青铜器与玉器让人重新认识黄河西岸。', aliases: ['芮国', '梁带村'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 41, name: '韩城市博物馆', shortName: '韩城市博物馆', city: '渭南', area: '韩城市', grade: '4A', category: '博物馆', tags: ['古城', '古建', '历史'], gatePrice: 50, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '文庙、东营庙与城隍庙连成一片，逛馆也是逛古城。', aliases: ['韩城博物馆', '文庙'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 42, name: '关帝家庙', shortName: '关帝家庙', city: '运城', area: '盐湖区', grade: 'A', category: '历史人文', tags: ['关公文化', '古建', '寻根'], gatePrice: 25, cardPrice: 0, limit: 3, rule: '春节、五一、十一不可用', reservationDays: 1, blurb: '关公故里常平村的家庙，比祖庙更添几分家常与亲近。', aliases: ['常平关帝庙', '关帝家庙'], bestMonths: [4, 5, 9, 10] },
    { id: 43, name: '五龙河', shortName: '五龙河', city: '十堰', area: '郧西县', grade: '4A', category: '自然山水', tags: ['峡谷', '瀑布', '避暑'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '五一、十一不可用', reservationDays: 0, blurb: '五龙河谷里瀑布相连，夏天走一趟清凉解暑。', aliases: ['五龙河景区'], bestMonths: [6, 7, 8, 9] },
    { id: 44, name: '木王国家森林公园', shortName: '木王国家森林公园', city: '商洛', area: '镇安县', grade: '4A', category: '自然山水', tags: ['森林', '杜鹃', '避暑'], gatePrice: 60, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '秦岭中段的原始森林，春天杜鹃成海，夏天清凉宜人。', aliases: ['木王'], bestMonths: [4, 5, 6, 7, 8, 9, 10] },
    { id: 45, name: '后土祠', shortName: '后土祠', city: '运城', area: '万荣县', grade: '4A', category: '历史人文', tags: ['古建', '祭祀文化', '黄河'], gatePrice: 20, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 1, blurb: '万荣庙前村的后土祠，秋风楼与黄河一起守了千年。', aliases: ['秋风楼'], bestMonths: [4, 5, 9, 10] },
    { id: 46, name: '照金香山旅游景区', shortName: '照金香山', city: '铜川', area: '耀州区', grade: '4A', category: '自然山水', tags: ['丹霞', '登山', '红色文化'], gatePrice: 25, cardPrice: 0, limit: 1, rule: '农历三月初一至十五不可用', reservationDays: 0, blurb: '丹霞山体与秋日红叶相映，也是照金红色记忆的一部分。', aliases: ['香山'], bestMonths: [4, 5, 9, 10] },
    { id: 47, name: '圣天湖风景区', shortName: '圣天湖', city: '运城', area: '芮城县', grade: '4A', category: '自然山水', tags: ['湿地', '天鹅', '黄河'], gatePrice: 40, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '黄河岸边的湿地湖泊，冬日有成群越冬天鹅。', aliases: ['圣天湖'], bestMonths: [1, 2, 12] },
    { id: 48, name: '薛家寨景区', shortName: '薛家寨', city: '铜川', area: '耀州区', grade: '4A', category: '红色旅游', tags: ['红色旧址', '丹霞', '登山'], gatePrice: 25, cardPrice: 0, limit: 1, rule: '农历三月初一至十五不可用', reservationDays: 0, blurb: '悬崖上的红军旧址，丹霞石峰间还留着当年营寨的痕迹。', aliases: ['薛家寨'], bestMonths: [4, 5, 9, 10] },
    { id: 49, name: '玉华宫景区', shortName: '玉华宫', city: '铜川', area: '印台区', grade: '4A', category: '历史人文', tags: ['避暑行宫', '佛教', '森林'], gatePrice: 60, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '唐代皇家避暑行宫，也是玄奘晚年译经与圆寂之地。', aliases: ['玉华宫'], bestMonths: [6, 7, 8] },
    { id: 50, name: '石门山国家森林公园', shortName: '石门山', city: '咸阳', area: '旬邑县', grade: '3A', category: '自然山水', tags: ['森林', '登山', '避暑'], gatePrice: 35, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '渭北黄土高原上的绿色孤岛，林海与石峰都很出片。', aliases: ['石门山'], bestMonths: [6, 7, 8] },
    { id: 51, name: '丰图义仓', shortName: '丰图义仓', city: '渭南', area: '大荔县', grade: '4A', category: '历史人文', tags: ['粮仓', '古建', '黄河'], gatePrice: 28, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '清代大型民办粮仓至今仍在使用，仓城形制完整得少见。', aliases: ['丰图义仓'], bestMonths: [4, 5, 9, 10] },
    { id: 52, name: '甘泉大峡谷', shortName: '甘泉大峡谷', city: '延安', area: '甘泉县', grade: '4A', category: '自然山水', tags: ['峡谷', '丹霞', '摄影'], gatePrice: 98, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '被称作“黄土高原上的羚羊谷”，光影在红岩间流动。', aliases: ['雨岔大峡谷', '甘泉'], bestMonths: [4, 5, 9, 10] },
    { id: 53, name: '普照寺', shortName: '普照寺', city: '渭南', area: '韩城市', grade: '3A', category: '历史人文', tags: ['古建', '佛教', '元代建筑'], gatePrice: 20, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '韩城古城的元代木构建筑，梁架与彩塑都值得细看。', aliases: ['韩城普照寺'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 54, name: '虎啸滩', shortName: '虎啸滩', city: '十堰', area: '郧阳区', grade: '4A', category: '自然山水', tags: ['峡谷', '瀑布', '避暑'], gatePrice: 55, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '秦岭南麓的深峡瀑布群，水声如虎啸，因而得名。', aliases: ['虎啸滩景区'], bestMonths: [6, 7, 8, 9] },
    { id: 55, name: '陕西黄陵国家森林公园', shortName: '黄陵国家森林公园', city: '延安', area: '黄陵县', grade: '4A', category: '自然山水', tags: ['森林', '登山', '避暑'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '子午岭林区里的“天然氧吧”，秋天层林尽染。', aliases: ['黄陵森林公园'], bestMonths: [6, 7, 8, 9, 10] },
    { id: 56, name: '石泉鬼谷岭景区', shortName: '鬼谷岭', city: '安康', area: '石泉县', grade: '4A', category: '自然山水', tags: ['登山', '云雾', '鬼谷文化'], gatePrice: 80, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 0, blurb: '云雾山里的鬼谷子传说，石林、草甸与云海一路相伴。', aliases: ['鬼谷岭'], bestMonths: [4, 5, 9, 10] },
    { id: 57, name: '唐家民俗博物馆', shortName: '唐家民俗博物馆', city: '咸阳', area: '旬邑县', grade: '3A', category: '博物馆', tags: ['民居', '砖雕', '民俗'], gatePrice: 35, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '渭北少有的大型庄园式民居，砖木石雕处处见功夫。', aliases: ['唐家大院', '唐家'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 58, name: '云集生态园', shortName: '云集生态园', city: '咸阳', area: '永寿县', grade: '4A', category: '休闲度假', tags: ['田园', '亲子', '露营'], gatePrice: 60, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '槐林间的田园综合体，采摘、露营、散步可以待上一整天。', aliases: ['云集'], bestMonths: [4, 5, 9, 10] },
    { id: 59, name: '东岳庙', shortName: '东岳庙', city: '运城', area: '万荣县', grade: 'A', category: '历史人文', tags: ['古建', '飞云楼', '木构'], gatePrice: 10, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '万荣东岳庙的飞云楼，是“中华第一木楼”级别的古建瑰宝。', aliases: ['飞云楼'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 60, name: '绛州署景区', shortName: '绛州署', city: '运城', area: '新绛县', grade: '3A', category: '历史人文', tags: ['古衙署', '古建', '历史'], gatePrice: 40, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '一座保存完整的古代州级衙署，大堂、六房与园林依次展开。', aliases: ['绛州署', '新绛'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 61, name: '司马光祠', shortName: '司马光祠', city: '运城', area: '夏县', grade: '4A', category: '历史人文', tags: ['名人', '古建', '研学'], gatePrice: 30, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '涑水河畔的司马光祖茔与祠堂，石碑与古柏都很肃穆。', aliases: ['司马光'], bestMonths: [4, 5, 9, 10] },
    { id: 62, name: '西安金龙峡风景区', shortName: '金龙峡', city: '西安', area: '鄠邑区', grade: '4A', category: '自然山水', tags: ['峡谷', '瀑布', '亲水'], gatePrice: 45, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '将军山下的一段峡谷，九曲栈道串起飞瀑与深潭。', aliases: ['金龙峡'], bestMonths: [6, 7, 8, 9] },
    { id: 63, name: '平利天书峡景区', shortName: '天书峡', city: '安康', area: '平利县', grade: '4A', category: '自然山水', tags: ['峡谷', '溪流', '避暑'], gatePrice: 70, cardPrice: 0, limit: 1, rule: '5月-10月可用', reservationDays: 0, blurb: '岩壁如叠叠书页，峡谷里溪水清凉，夏天走最舒服。', aliases: ['天书峡'], bestMonths: [6, 7, 8] },
    { id: 64, name: '黎坪国家森林公园', shortName: '黎坪国家森林公园', city: '汉中', area: '南郑区', grade: '4A', category: '自然山水', tags: ['森林', '红叶', '避暑'], gatePrice: 45, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '陕南的秋色担当，红叶、瀑布与原始森林一次看够。', aliases: ['黎坪'], bestMonths: [6, 7, 8, 9, 10] },
    { id: 65, name: '望仙大峡谷', shortName: '望仙大峡谷', city: '运城', area: '垣曲县', grade: '4A', category: '自然山水', tags: ['峡谷', '瀑布', '登山'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '历山深处的峡谷，三潭瀑布与后河水库一静一动。', aliases: ['望仙'], bestMonths: [5, 6, 7, 8, 9, 10] },
    { id: 66, name: '阳城驿闯王寨景区', shortName: '闯王寨', city: '商洛', area: '商南县', grade: '4A', category: '历史人文', tags: ['古驿', '山寨', '历史'], gatePrice: 90, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '古阳城驿与闯王寨连成一线，茶马古道与明末故事在此交汇。', aliases: ['闯王寨', '阳城驿'], bestMonths: [4, 5, 9, 10] },
    { id: 67, name: '玉皇山红色旅游景区', shortName: '玉皇山', city: '十堰', area: '郧阳区', grade: 'A', category: '红色旅游', tags: ['红色文化', '登山', '遗址'], gatePrice: 40, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '中原突围的战斗遗址藏在郧阳山间，登高也看得到层叠群山。', aliases: ['玉皇山'], bestMonths: [4, 5, 9, 10] },
    { id: 68, name: '白河庙山寨景区', shortName: '庙山寨', city: '安康', area: '白河县', grade: '3A', category: '历史人文', tags: ['山寨', '道教', '登山'], gatePrice: 35, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '白河山脊上的古寨与庙宇，胜在人少清静、视野开阔。', aliases: ['庙山寨', '白河山庙山寨景区'], bestMonths: [4, 5, 9, 10] },
    { id: 69, name: '万安禅院', shortName: '万安禅院', city: '延安', area: '黄陵县', grade: '3A', category: '历史人文', tags: ['石窟', '宋代', '古建'], gatePrice: 15, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '子午岭深处的宋代石窟，千佛造像保存得意外完整。', aliases: ['万安禅院石窟', '千佛洞'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 70, name: '绛县紫云寺', shortName: '紫云寺', city: '运城', area: '绛县', grade: '2A', category: '历史人文', tags: ['古建', '佛教', '清幽'], gatePrice: 40, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '绛县山中的清幽古寺，适合顺路补一处安静的人文停留。', aliases: ['紫云寺'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 71, name: '鲸鱼沟竹海景区', shortName: '鲸鱼沟竹海', city: '西安', area: '灞桥区', grade: '3A', category: '自然山水', tags: ['竹海', '徒步', '亲子'], gatePrice: 25, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '西安近郊少见的成片竹海，半天轻徒步刚刚好。', aliases: ['鲸鱼沟', '竹海'], bestMonths: [4, 5, 9, 10] },
    { id: 72, name: '西安热雪奇迹', shortName: '热雪奇迹', city: '西安', area: '灞桥区 · 国际港务区', grade: 'A', category: '冰雪运动', tags: ['滑雪', '室内', '亲子'], gatePrice: 128, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 1, blurb: '一年四季都能上雪的室内雪场，地铁可达，说走就走。', aliases: ['热雪奇迹', '滑雪'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 73, name: '西安市临潼区鸿门宴博物馆', shortName: '鸿门宴博物馆', city: '西安', area: '临潼区', grade: 'A', category: '博物馆', tags: ['楚汉', '遗址', '研学'], gatePrice: 30, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '鸿门坂上的楚汉旧地，把《史记》里最紧张的一场饭局走一遍。', aliases: ['鸿门宴'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 74, name: '鲁班奇幻乐园', shortName: '鲁班奇幻乐园', city: '西安', area: '莲湖区 · 大唐西市', grade: 'A', category: '亲子乐园', tags: ['机械闯关', '亲子', '室内'], gatePrice: 108, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '大唐西市里的机械探险乐园，把鲁班机关变成闯关游戏。', aliases: ['鲁班'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 75, name: '嘉祥农业观光体验园', shortName: '嘉祥农业观光园', city: '西安', area: '长安区', grade: 'A', category: '亲子乐园', tags: ['农事', '亲子', '研学'], gatePrice: 29, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '秦岭北麓的亲子农园，采摘、农事体验适合带小朋友放电。', aliases: ['嘉祥'], bestMonths: [4, 5, 9, 10] },
    { id: 76, name: '电视塔-恐龙世界大冒险VR', shortName: '恐龙世界大冒险', city: '西安', area: '雁塔区', grade: 'A', category: '亲子乐园', tags: ['VR', '恐龙', '亲子'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '在电视塔下戴上 VR 回到史前，和恐龙来一次近距离照面。', aliases: ['电视塔', '恐龙', 'VR'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 77, name: '白鹿原影视城《夜谭·白鹿原》', shortName: '夜谭·白鹿原', city: '西安', area: '蓝田县', grade: 'A', category: '演艺演出', tags: ['夜游', '沉浸式', '实景'], gatePrice: 68, cardPrice: 0, limit: 1, rule: '法定节假日不可用', reservationDays: 1, blurb: '入夜后的白鹿原，灯影与故事一起把人带进关中旧事。', aliases: ['白鹿原', '夜谭'], bestMonths: [4, 5, 6, 7, 8, 9, 10] },
    { id: 78, name: '武陵不夜城', shortName: '武陵不夜城', city: '十堰', area: '竹溪县', grade: '3A', category: '休闲度假', tags: ['夜游', '街区', '美食'], gatePrice: 40, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '竹溪的夜色街区，晚饭后慢慢逛，顺便把鄂西北小吃尝一遍。', aliases: ['竹溪', '不夜城'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 79, name: '龙韵村 - 无天武当', shortName: '龙韵村·无天武当', city: '十堰', area: '郧阳区', grade: '3A', category: '休闲度假', tags: ['沉浸式', '夜游', '亲子'], gatePrice: 29, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '龙韵村里的沉浸式体验，把武当传说做成可走入的场景。', aliases: ['龙韵村'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 80, name: '龙韵村 - 黑暗传', shortName: '龙韵村·黑暗传', city: '十堰', area: '郧阳区', grade: '3A', category: '演艺演出', tags: ['沉浸式', '史诗', '夜游'], gatePrice: 59.9, cardPrice: 0, limit: 3, rule: '全年不限，MR眼镜体验现场需付费', reservationDays: 0, blurb: '以汉民族创世史诗《黑暗传》为底的沉浸演出，光影很有想象力。', aliases: ['龙韵村', '黑暗传'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 81, name: '秦巴生态植物园', shortName: '秦巴生态植物园', city: '十堰', area: '茅箭区', grade: '4A', category: '自然山水', tags: ['植物', '赏花', '亲子'], gatePrice: 40, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '离十堰城区不远的山谷花园，春天梅花与郁金香开得热闹。', aliases: ['秦巴植物园'], bestMonths: [3, 4, 5] },
    { id: 82, name: '汉江绿谷', shortName: '汉江绿谷', city: '十堰', area: '郧阳区', grade: '4A', category: '休闲度假', tags: ['田园', '亲子', '露营'], gatePrice: 50, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '汉江边的田园综合体，花海、草坪与露营区适合全家慢游。', aliases: ['汉江绿谷'], bestMonths: [4, 5, 9, 10] },
    { id: 83, name: '常宁宫·行宫', shortName: '常宁宫', city: '西安', area: '长安区', grade: 'A', category: '历史人文', tags: ['行宫', '唐文化', '亲子'], gatePrice: 29.9, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '神禾原上的唐代行宫旧址，如今是能吃饭、能散步的园林。', aliases: ['常宁宫'], bestMonths: [4, 5, 9, 10] },
    { id: 84, name: '郧阳水都乐园', shortName: '郧阳水都乐园', city: '十堰', area: '郧阳区', grade: '2A', category: '亲子乐园', tags: ['乐园', '亲水', '亲子'], gatePrice: 90, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '郧阳城边的亲水乐园，夏天带小朋友玩水正合适。', aliases: ['水都乐园'], bestMonths: [6, 7, 8] },
    { id: 85, name: '绛北大峡谷', shortName: '绛北大峡谷', city: '运城', area: '绛县', grade: 'A', category: '自然山水', tags: ['峡谷', '徒步', '避暑'], gatePrice: 50, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '绛县北部的原生态峡谷，人少水清，适合喜欢安静徒步的人。', aliases: ['绛北大峡谷'], bestMonths: [6, 7, 8, 9] },
    { id: 86, name: '临晋县衙', shortName: '临晋县衙', city: '运城', area: '临猗县', grade: 'A', category: '历史人文', tags: ['古衙署', '元代木构', '历史'], gatePrice: 30, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '晋南保存完整的元代县衙大堂，一堂一院仍能看出旧时县治格局。', aliases: ['临猗', '临晋'], bestMonths: [4, 5, 9, 10] },
    { id: 87, name: '绛州文庙', shortName: '绛州文庙', city: '运城', area: '新绛县', grade: 'A', category: '历史人文', tags: ['文庙', '古建', '儒学'], gatePrice: 20, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '新绛古城里的千年文庙，大成殿与古柏沉淀着绛州的文脉。', aliases: ['新绛文庙', '文庙'], bestMonths: [4, 5, 9, 10] },
    { id: 88, name: '西侯度遗址', shortName: '西侯度遗址', city: '运城', area: '芮城县', grade: 'A', category: '历史人文', tags: ['旧石器', '用火遗址', '研学'], gatePrice: 30, cardPrice: 0, limit: 1, rule: '春节、五一、十一不可用', reservationDays: 1, blurb: '人类最早的用火遗址之一，黄河岸边的远古记忆。', aliases: ['西侯度', '芮城'], bestMonths: [4, 5, 9, 10] },
    { id: 89, name: '平利马盘山景区', shortName: '马盘山', city: '安康', area: '平利县', grade: '3A', category: '自然山水', tags: ['山地', '草甸', '度假'], gatePrice: 30, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '平利县城边的山地度假区，草甸、林海与云海适合周末慢游。', aliases: ['马盘山', '平利'], bestMonths: [6, 7, 8] },
    { id: 90, name: '平利芍药谷景区', shortName: '芍药谷', city: '安康', area: '平利县', grade: '3A', category: '自然山水', tags: ['花海', '溪谷', '赏花'], gatePrice: 49, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '秦巴山谷里的花海溪谷，春末芍药盛开时最值得一去。', aliases: ['芍药谷', '平利'], bestMonths: [4, 5] },
    { id: 91, name: '八鱼石刻博物馆', shortName: '八鱼石刻博物馆', city: '渭南', area: '大荔县', grade: '3A', category: '博物馆', tags: ['石刻', '古墓', '考古'], gatePrice: 20, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '大荔八鱼村的清代石墓群，石刻与建筑构件保存精美。', aliases: ['八鱼', '大荔'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 92, name: '药王故里景区', shortName: '药王故里', city: '铜川', area: '耀州区', grade: '3A', category: '历史人文', tags: ['药王文化', '古建', '研学'], gatePrice: 10, cardPrice: 0, limit: 3, rule: '全年不限', reservationDays: 0, blurb: '孙思邈故里孙塬村，药王祠、药王墓与古柏讲述医者故事。', aliases: ['孙塬', '药王祠'], bestMonths: [4, 5, 9, 10] },
    { id: 93, name: '昭陵博物馆', shortName: '昭陵博物馆', city: '咸阳', area: '礼泉县', grade: '3A', category: '博物馆', tags: ['唐陵', '碑刻', '博物馆'], gatePrice: 25, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '依托唐昭陵陪葬墓群建立的博物馆，碑刻与壁画精品云集。', aliases: ['礼泉', '烟霞'], bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 94, name: '卧虎岭景区动物园', shortName: '卧虎岭动物园', city: '商洛', area: '商州区', grade: '3A', category: '亲子乐园', tags: ['动物', '亲子', '登山'], gatePrice: 30, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '商州卧虎岭下的亲子动物园，山林间看动物、轻徒步。', aliases: ['卧虎岭', '商州'], bestMonths: [4, 5, 9, 10] },
    { id: 95, name: '凤冠山景区', shortName: '凤冠山', city: '商洛', area: '丹凤县', grade: '3A', category: '自然山水', tags: ['丹霞', '石窟', '登山'], gatePrice: 60, cardPrice: 0, limit: 1, rule: '全年不限', reservationDays: 0, blurb: '丹凤县城边的丹霞奇峰，石窟与观景台可俯瞰县城。', aliases: ['凤冠山', '丹凤'], bestMonths: [4, 5, 9, 10] },
    { id: 96, name: '镇安侏罗纪梦幻世界', shortName: '侏罗纪梦幻世界', city: '商洛', area: '镇安县', grade: '3A', category: '亲子乐园', tags: ['恐龙', '主题乐园', '亲子'], gatePrice: 10, cardPrice: 0, limit: 1, rule: '仅含园内小火车', reservationDays: 0, blurb: '镇安回龙镇的恐龙主题乐园，适合带孩子认识远古生物。', aliases: ['侏罗纪', '镇安'], bestMonths: [4, 5, 6, 7, 8, 9, 10] },
    { id: 97, name: '洛南音乐小镇秋沙鸭儿童乐园', shortName: '秋沙鸭儿童乐园', city: '商洛', area: '洛南县', grade: '3A', category: '亲子乐园', tags: ['无动力乐园', '亲子', '音乐小镇'], gatePrice: 69, cardPrice: 0, limit: 1, rule: '五一、十一不可用', reservationDays: 0, blurb: '洛南音乐小镇里的无动力儿童乐园，亲子遛娃轻松一站。', aliases: ['秋沙鸭', '音乐小镇'], bestMonths: [4, 5, 9, 10] },
    { id: 98, name: '沣东荷苑', shortName: '沣东荷苑', city: '西安', area: '长安区', grade: '3A', category: '自然山水', tags: ['荷塘', '赏花', '近郊'], gatePrice: 19.9, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '沣东的千亩荷塘，夏日赏荷、秋日采藕，近郊慢游好去处。', aliases: ['千荷苑', '荷苑'], bestMonths: [6, 7, 8, 9] },
    { id: 99, name: '太阳葡萄小镇', shortName: '太阳葡萄小镇', city: '西安', area: '长安区', grade: 'A', category: '休闲度假', tags: ['葡萄', '采摘', '亲子'], gatePrice: 45, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 1, blurb: '长安引镇的葡萄主题小镇，采摘、萌宠与田园餐饮一站配齐。', aliases: ['太阳葡萄', '引镇'], bestMonths: [7, 8, 9, 10] },
    { id: 100, name: '常宁宫园林酒店游泳馆', shortName: '常宁宫游泳馆', city: '西安', area: '长安区', grade: '3A', category: '休闲度假', tags: ['游泳', '亲子', '运动'], gatePrice: 98, cardPrice: 0, limit: 3, rule: '法定节假日不可用', reservationDays: 0, blurb: '常宁宫园林酒店里的游泳馆，逛完行宫顺路游泳放松。', aliases: ['常宁宫游泳馆', '游泳馆'], bestMonths: [6, 7, 8] }
  ];

  // 年卡之外的免费开放景点（参考清单，非年卡权益；开放、预约与收费项目以景区官方公告为准）。
  var freeSpots = [
    { id: 201, name: '陕西历史博物馆', shortName: '陕西历史博物馆', city: '西安', area: '雁塔区', grade: '—', category: '博物馆', tags: ['博物馆', '历史', '镇馆之宝'], aliases: ['陕历博', '陕西历史博物馆'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 1, isFreeOpen: true, freeNote: '免费开放，通常需提前在官方渠道实名预约，周一闭馆（以官方公告为准）。', blurb: '中国第一座大型现代化国家级博物馆，周秦汉唐文物云集，常设展免费开放。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 202, name: '西安博物院', shortName: '西安博物院', city: '西安', area: '碑林区', grade: '—', category: '博物馆', tags: ['博物馆', '小雁塔', '园林'], aliases: ['小雁塔', '西安博物院'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 1, isFreeOpen: true, freeNote: '免费开放，通常需提前预约，周二闭馆（以官方公告为准）。', blurb: '博物馆、小雁塔与园林合在一处，闹中取静，适合慢慢逛半天。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 203, name: '大唐不夜城', shortName: '大唐不夜城', city: '西安', area: '曲江新区', grade: '—', category: '休闲度假', tags: ['夜游', '步行街', '演出'], aliases: ['不夜城'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '开放式步行街区，全天可逛；部分演出与体验项目另收费。', blurb: '灯光与唐风演艺串起的步行街，入夜后最热闹，适合饭后慢慢走。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 204, name: '大明宫国家遗址公园', shortName: '大明宫遗址公园', city: '西安', area: '新城区', grade: '—', category: '历史人文', tags: ['遗址', '唐文化', '散步'], aliases: ['大明宫', '丹凤门'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '遗址公园免费开放区域常年可逛，部分展馆与观光车另收费。', blurb: '唐代宫城遗址上的城市公园，丹凤门与太液池一带适合散步骑行。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 205, name: '曲江池遗址公园', shortName: '曲江池遗址公园', city: '西安', area: '曲江新区', grade: '—', category: '休闲度假', tags: ['公园', '湖景', '夜游'], aliases: ['曲江池', '南湖'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '开放式城市公园，全天免费开放。', blurb: '曲江池水与唐风园林相连，傍晚沿湖散步看日落很舒服。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 206, name: '兴庆宫公园', shortName: '兴庆宫公园', city: '西安', area: '碑林区', grade: '—', category: '休闲度假', tags: ['公园', '赏花', '亲子'], aliases: ['兴庆公园'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '免费开放的城市公园，春季赏花人气较高。', blurb: '老西安人的城市公园，春季郁金香与牡丹盛开时最热闹。', bestMonths: [3, 4, 5] },
    { id: 207, name: '汉城湖景区', shortName: '汉城湖景区', city: '西安', area: '未央区', grade: '—', category: '自然山水', tags: ['湖景', '汉文化', '骑行'], aliases: ['汉城湖'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '景区免费开放，游船与部分体验项目另收费。', blurb: '沿汉长安城遗址水系展开的湖景公园，大风阁与骑行道都值得一走。', bestMonths: [4, 5, 9, 10] },
    { id: 208, name: '昆明池·七夕公园', shortName: '昆明池·七夕公园', city: '西安', area: '长安区', grade: '—', category: '自然山水', tags: ['湖景', '骑行', '亲子'], aliases: ['昆明池'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '公园免费开放，部分游乐与体验项目另收费。', blurb: '仿汉昆明池而建的大片水面，环湖骑行和傍晚落日都很出片。', bestMonths: [4, 5, 6, 7, 8, 9, 10] },
    { id: 209, name: '永兴坊', shortName: '永兴坊', city: '西安', area: '新城区', grade: '—', category: '历史人文', tags: ['美食', '街区', '非遗'], aliases: ['永兴坊'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '开放式美食文化街区，免费进入，餐饮消费自理。', blurb: '城墙根下的陕西非遗美食街区，摔碗酒与各地小吃集中。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 210, name: '诗经里', shortName: '诗经里', city: '西安', area: '长安区', grade: '—', category: '历史人文', tags: ['小镇', '诗经', '亲子'], aliases: ['诗经里小镇'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '开放式文化小镇，免费进入，部分体验项目另收费。', blurb: '以《诗经》为主题的沣河小镇，青瓦木构与临水街巷适合拍照。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 211, name: '茯茶镇', shortName: '茯茶镇', city: '咸阳', area: '泾阳县', grade: '—', category: '休闲度假', tags: ['小镇', '茶文化', '美食'], aliases: ['茯茶小镇'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '开放式茶文化小镇，免费进入，部分体验项目另收费。', blurb: '泾阳茯茶主题小镇，关中民居间遍布茶馆与小吃铺。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 212, name: '袁家村', shortName: '袁家村', city: '咸阳', area: '礼泉县', grade: '—', category: '休闲度假', tags: ['民俗', '美食', '乡村'], aliases: ['袁家村'], gatePrice: 0, cardPrice: 0, limit: null, rule: '常年免费开放', reservationDays: 0, isFreeOpen: true, freeNote: '开放式关中民俗村，免费进入，餐饮与体验项目自理。', blurb: '关中民俗与乡村美食聚集地，石板街两旁都是手工作坊和小吃。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }
  ];

  // 年卡之外的付费参考景点（参考清单，非年卡权益；票价、开放与预约以景区官方公告为准）。
  var paidSpots = [
    { id: 301, name: '秦始皇帝陵博物院（兵马俑）', shortName: '兵马俑', city: '西安', area: '临潼区', grade: '5A', category: '博物馆', tags: ['世界遗产', '秦文化', '兵马俑'], aliases: ['兵马俑', '秦始皇陵', '秦始皇帝陵博物院'], gatePrice: 120, cardPrice: 0, limit: null, rule: '需实名预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥120（旺季），通常需提前实名预约；票价、开放与预约规则以景区官方公告为准。', blurb: '世界文化遗产，一号坑、二号坑、三号坑与铜车马展厅共同呈现大秦军阵。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 302, name: '华清宫', shortName: '华清宫', city: '西安', area: '临潼区', grade: '5A', category: '历史人文', tags: ['皇家园林', '温泉', '西安事变旧址'], aliases: ['华清池', '华清宫'], gatePrice: 120, cardPrice: 0, limit: null, rule: '需实名预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥120（旺季），含华清池园区；《长恨歌》等演出另行购票，以景区官方公告为准。', blurb: '骊山脚下的唐代皇家园林，华清池、长生殿与西安事变旧址同处一园。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 303, name: '大雁塔·大慈恩寺', shortName: '大雁塔', city: '西安', area: '雁塔区', grade: '4A', category: '历史人文', tags: ['唐代古塔', '佛教', '地标'], aliases: ['大慈恩寺', '大雁塔'], gatePrice: 40, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥40（大慈恩寺），登大雁塔需另行购票；以景区官方公告为准。', blurb: '玄奘法师主持修建的唐代佛塔，大慈恩寺内可近观塔身与雁塔题名碑。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 304, name: '西安钟楼', shortName: '钟楼', city: '西安', area: '碑林区', grade: '4A', category: '历史人文', tags: ['明代建筑', '地标', '夜景'], aliases: ['西安钟楼', '钟楼'], gatePrice: 30, cardPrice: 0, limit: null, rule: '现场或线上购票，以官方公告为准', reservationDays: 0, isPaidOpen: true, paidNote: '参考门票 ¥30；钟鼓楼联票与开放时间以景区官方公告为准。', blurb: '西安城中心的明代钟楼，登楼可俯瞰四条大街与城墙内外。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 305, name: '西安鼓楼', shortName: '鼓楼', city: '西安', area: '碑林区', grade: '4A', category: '历史人文', tags: ['明代建筑', '鼓乐', '地标'], aliases: ['西安鼓楼', '鼓楼'], gatePrice: 30, cardPrice: 0, limit: null, rule: '现场或线上购票，以官方公告为准', reservationDays: 0, isPaidOpen: true, paidNote: '参考门票 ¥30；钟鼓楼联票与开放时间以景区官方公告为准。', blurb: '与钟楼相望的明代鼓楼，楼上陈列鼓文化展品，傍晚灯光尤其好看。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 306, name: '西安碑林博物馆', shortName: '碑林博物馆', city: '西安', area: '碑林区', grade: '5A', category: '博物馆', tags: ['碑刻', '书法', '博物馆'], aliases: ['碑林', '西安碑林博物馆'], gatePrice: 65, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥65（旺季）；票价与开放区域以景区官方公告为准。', blurb: '中国收藏碑石最早、数量最多的博物馆之一，颜柳欧褚名碑与《开成石经》汇聚于此。', bestMonths: [3, 4, 5, 9, 10, 11] },
    { id: 307, name: '乾陵', shortName: '乾陵', city: '咸阳', area: '乾县', grade: '5A', category: '历史人文', tags: ['唐陵', '石刻', '世界遗产'], aliases: ['乾陵', '乾陵博物馆'], gatePrice: 100, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥100（旺季，含乾陵与陪葬墓区）；以景区官方公告为准。', blurb: '唐高宗与武则天合葬陵，梁山山势与司马道石刻气势开阔。', bestMonths: [4, 5, 9, 10] },
    { id: 308, name: '汉阳陵博物院', shortName: '汉阳陵', city: '咸阳', area: '渭城区', grade: '4A', category: '博物馆', tags: ['汉陵', '地下遗址', '博物馆'], aliases: ['汉阳陵', '汉阳陵博物院'], gatePrice: 70, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥70（旺季）；票价与开放区域以景区官方公告为准。', blurb: '汉景帝与王皇后合葬陵，地下遗址博物馆可近距离看陪葬坑与陶俑。', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { id: 309, name: '华山风景名胜区', shortName: '华山', city: '渭南', area: '华阴市', grade: '5A', category: '自然山水', tags: ['五岳', '登山', '险峰'], aliases: ['华山', '西岳华山'], gatePrice: 160, cardPrice: 0, limit: null, rule: '需实名预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥160（旺季），索道与进山车另计；以景区官方公告为准。', blurb: '五岳之西岳，千尺幢、长空栈道与东峰日出构成险峻山景。', bestMonths: [4, 5, 9, 10] },
    { id: 310, name: '黄河壶口瀑布', shortName: '壶口瀑布', city: '延安', area: '宜川县', grade: '5A', category: '自然山水', tags: ['黄河', '瀑布', '摄影'], aliases: ['壶口瀑布', '黄河壶口瀑布'], gatePrice: 100, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥100（旺季，陕西侧）；水量与开放情况以景区官方公告为准。', blurb: '黄河在晋陕峡谷骤然收束，跌入龙槽，激起漫天水雾与雷鸣般水声。', bestMonths: [4, 5, 9, 10] },
    { id: 311, name: '黄帝陵', shortName: '黄帝陵', city: '延安', area: '黄陵县', grade: '5A', category: '历史人文', tags: ['人文始祖', '古柏', '祭祀'], aliases: ['黄帝陵', '轩辕庙'], gatePrice: 75, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥75（旺季）；票价与祭祀活动安排以景区官方公告为准。', blurb: '中华民族人文始祖轩辕黄帝的陵寝，桥山古柏与轩辕庙建筑群肃穆幽深。', bestMonths: [4, 5, 9, 10] },
    { id: 312, name: '永乐宫', shortName: '永乐宫', city: '运城', area: '芮城县', grade: '4A', category: '历史人文', tags: ['元代壁画', '道教', '古建'], aliases: ['永乐宫', '大纯阳万寿宫'], gatePrice: 60, cardPrice: 0, limit: null, rule: '需预约购票，以官方公告为准', reservationDays: 1, isPaidOpen: true, paidNote: '参考门票 ¥60；壁画保护与开放安排以景区官方公告为准。', blurb: '元代全真教宫观，三清殿《朝元图》壁画规模宏大、线条精绝。', bestMonths: [3, 4, 5, 9, 10, 11] }
  ];

  // 旧版（84 项）编号 → 2027.3 新编号；旧 59 平利桃花溪已不在新签约名单，映射为 null。
  var legacyIdMap = {};
  (function () {
    var oldId;
    for (oldId = 1; oldId <= 58; oldId += 1) legacyIdMap[String(oldId)] = oldId + 2;
    legacyIdMap['59'] = null;
    for (oldId = 60; oldId <= 84; oldId += 1) legacyIdMap[String(oldId)] = oldId + 1;
  })();

  var routes = [
    {
      id: 'xian-changan-family',
      title: '长安亲子一日',
      city: '西安',
      theme: '亲子乐园',
      summary: '动物园、行宫园林与电视塔 VR，一天照顾到孩子和大人的体力。',
      note: '上午先去看动物，午后到常宁宫歇脚，傍晚回城到电视塔玩 VR。三处均为免费权益，动物园需提前 1 天预约。',
      days: [{ label: '一日', itemIds: [5, 83, 76] }]
    },
    {
      id: 'xian-huyi-mountain',
      title: '鄠邑山水一日',
      city: '西安',
      theme: '自然山水',
      summary: '太平瀑布与金龙峡同在山脚，自驾串起来不赶路。',
      note: '两处相距约 20 公里，建议自驾。太平国家森林公园需提前 1 天预约，金龙峡可约当天；带好防滑鞋。',
      days: [{ label: '一日', itemIds: [7, 62] }]
    },
    {
      id: 'xian-west-indoor',
      title: '西郊室内一日',
      city: '西安',
      theme: '亲子乐园',
      summary: '西市文物、鲁班机关与海洋馆都在莲湖，下雨天也能稳稳走完。',
      note: '上午大唐西市博物馆，下午在同一片区的鲁班奇幻乐园闯关，傍晚去太奥广场的幻太奇海洋馆。鲁班奇幻乐园需提前 1 天预约。',
      days: [{ label: '一日', itemIds: [25, 74, 11] }]
    },
    {
      id: 'xian-lintong-show',
      title: '临潼楚汉与秦史一日',
      city: '西安',
      theme: '演艺演出',
      summary: '上午鸿门宴旧地，下午到兵马俑东侧看《永生的军团》。',
      note: '两处都在临潼，适合自驾或打车串联；演出场次与入场规则以官方小程序为准。演出为卡内补差 ¥100。',
      days: [{ label: '一日', itemIds: [73, 14] }]
    },
    {
      id: 'hancheng-culture',
      title: '韩城文史一日',
      city: '渭南',
      theme: '历史人文',
      summary: '从司马迁祠到韩城古城，再到泌水河谷的党家村，一天读完史记与民居。',
      note: '西安自驾到韩城约 2 小时。三处均免费，时间充裕可再加梁带村芮国遗址博物馆或普照寺。',
      days: [{ label: '一日', itemIds: [35, 41, 38] }]
    },
    {
      id: 'tongchuan-zhaojin',
      title: '照金丹霞一日',
      city: '铜川',
      theme: '红色旅游',
      summary: '薛家寨的悬崖旧址与香山的丹霞山色，同在照金镇。',
      note: '建议上午先走薛家寨，下午去照金香山；两处都限 1 次，山路较多，穿舒适的鞋。',
      days: [{ label: '一日', itemIds: [48, 46] }]
    },
    {
      id: 'yuncheng-two-days',
      title: '运城黄河古建两日',
      city: '运城',
      theme: '历史人文',
      summary: '第一天永济、万荣沿黄河看名楼与后土祠，第二天万荣李家大院与解州关公故里。',
      note: '适合自驾：D1 鹳雀楼 → 后土祠，D2 李家大院 → 关公故里。后土祠限 1 次且需提前 1 天预约，鹳雀楼与关公故里也需提前 1 天预约。',
      days: [
        { label: '第一天', itemIds: [21, 45] },
        { label: '第二天', itemIds: [37, 30] }
      ]
    },
    {
      id: 'shiyan-yunyang-two-days',
      title: '郧阳山水两日',
      city: '十堰',
      theme: '自然山水',
      summary: '虎啸滩、九龙瀑与龙韵村、水都乐园交叉安排，山水和夜游都不落下。',
      note: '郧阳区景点相对集中，建议住十堰市区或郧阳城区。D1 下午虎啸滩，晚上龙韵村；D2 九龙瀑大峡谷，返程前到水都乐园。',
      days: [
        { label: '第一天', itemIds: [54, 79] },
        { label: '第二天', itemIds: [22, 84] }
      ]
    }
  ];

  return { meta: meta, cities: cities, attractions: attractions, freeSpots: freeSpots, paidSpots: paidSpots, routes: routes, legacyIdMap: legacyIdMap };
});
