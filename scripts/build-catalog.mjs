// 由已人工核对的候选、定位证据和原创知识卡生成发布数据；不联网。
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { containsPoint, placesForRegion } from '../src/lib/geo.mjs';
const read = async file => JSON.parse(await readFile(file, 'utf8'));
const regions = (await read('public/data/regions.geojson')).features;
const matches = await read('scripts/catalog-matches.json');
const notes = new Map((await readFile('scripts/catalog-notes.tsv','utf8')).split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => { const [name,theme,summary,question] = l.split('|'); return [name,{theme,summary,question}]; }));
const themes = {
  湖泊湿地: ['自然山水','#71998b','从湖岸、水面和周围土地利用三层展开观察。水体的生态功能与岸边居民生活相互联系，不能只用面积或景色判断其价值。可以先标出入水与出水方向，再对比不同岸段的植被、道路和建设密度。记录季节及天气条件，避免把一次看到的水位或动物活动当成全年都相同的状态。'],
  古建遗址: ['人文古迹','#ae9470','认识建筑与遗址需要区分原有遗存、历次修缮和为展示增加的设施。先记录材料、结构及空间布局，再阅读年代与用途说明，能够减少仅凭外观判断历史的误差。将遗址放入周边道路、地形和水系中，可以理解其选址条件；没有明确依据的故事，应保留为待查问题。'],
  现代建筑: ['城市记忆','#809daa','建筑和桥梁既回应工程条件，也塑造公共生活。观察时可以分开记录结构、通行方式、周边连接和停留空间，再讨论设计如何影响人的行为。地图能够说明位置与距离，却不能代替对实际体验的观察；比较工作日与休息日的使用情况，有助于理解公共设施的多种功能。'],
  古镇街巷: ['人文古迹','#9e8b74','阅读古镇时，不妨把街道看作由居民、商户、游客共同使用的空间。沿着河道和街巷记录入口、桥梁与公共设施，再比较居住和商业的分布。历史街区的价值也包括生活关系与地方记忆，不能简单等同于仿古立面；对新建和修复部分，应查看现场说明与相关文献。'],
  文学艺术: ['城市记忆','#a17b77','人物与艺术场所适合从作品、经历和地方环境三个方向阅读。先辨认材料是原作、复制件还是后来的展示设计，再思考不同媒介怎样传递人物形象。地方记忆是认识人物的一条线索，却不能代替对其作品与历史背景的理解；把自己的观察与来源材料分开记录，有助于形成独立判断。'],
  宗教建筑: ['人文古迹','#a28a67','宗教场所同时具有信仰实践、建筑艺术和地方文化等层面。可以在尊重活动秩序的前提下观察院落、轴线、山水环境及周边街区。建筑外观不能直接证明建造年代，修缮与重建也可能改变原貌。阅读历史资料时，应区分宗教传统、地方传说与能够被文献或实物验证的事实。'],
  森林山地: ['自然山水','#759177','观察山地时，可以把地形、植被和人类活动分成三个图层。先看坡度与山脊走向，再看道路和建筑怎样适应高差，最后记录林地与开敞空间的分布。一次游览不能完整代表生态状况；比较不同时段的资料，并区分自然生长与人工经营，可以建立更可靠的景观理解。'],
  历史纪念: ['城市记忆','#9a8880','纪念场所既保存历史材料，也表达当代社会如何纪念过去。阅读时应区分事件发生的年代、设施建成的年代及后来补充的展陈。时间轴和地图可以帮助核对叙事，人物名录则把宏观事件与具体生命联系起来。把实物、照片、文字和口述资料相互印证，比只记住结论更有价值。'],
  科学博物馆: ['城市记忆','#76979b','科学展示的核心是解释现象与证据之间的关系。参观时可先提出一个问题，再记录展品展示了什么证据、用了什么模型，以及模型有哪些简化。互动装置的效果并不等同于完整的科学实验；比较不同解释并寻找可重复验证的过程，有助于把观看体验转化为有依据的认识。'],
  动物科普: ['自然山水','#8c9b72','认识动物时应同时关注物种、生境与福利。展牌能提供名称和生态信息，现场观察则可记录活动方式及其与环境的关系。人工展示条件与野外栖息地有明显差异，不宜把圈养状态直接当作自然行为的全貌。学习记录应避免追逐、投喂或干扰动物，并继续查阅可靠的保护资料。'],
  地质观察: ['自然山水','#a28e72','地质景观的形成通常涉及远长于人类生活的时间尺度。观察时可先描述岩石的形状、排列、裂隙及位置，再结合地质说明讨论可能的过程。形状相似不意味着成因相同，旅游中的形象比喻也不等同于科学解释。记录能支持判断的具体证据，比记住一个听起来生动的故事更有帮助。'],
  文化博物馆: ['城市记忆','#9d8c75','地方博物馆适合练习从具体材料认识区域历史。选择一件展品，记录材料、年代依据、发现地点与原有用途，再追问它与其他展品的联系。展陈顺序是一种叙事选择，并不等于历史只有一种解释。把文物、文献与地图相互对照，可以理解生产、交换和日常生活之间的关联。'],
  城市公园: ['自然山水','#8ba083','公园是研究日常城市地理的便利地点。可以分别记录入口、步道、树荫、休息设施及不同人群的活动，再把这些观察放回周围道路与居住区中。面积大不一定意味着可达性好，景观整齐也不代表生态功能完整。通过比较两个公园的服务范围，可以讨论公共空间如何更公平地服务居民。'],
  主题乐园: ['城市记忆','#af9578','主题空间通过场景、路线与活动组织体验。学习时可区分历史或科学事实、艺术设计和娱乐叙事，再观察建筑及道路怎样引导注意力。地图能够帮助理解设施布局，但不能代替对内容准确性的判断。比较展牌与可靠资料，也可以思考公共教育和旅游消费在同一场所如何共存。'],
  花田园艺: ['自然山水','#979b72','植物景观同时具有生物生长、人工管理与公众观看三个层面。可记录植物的季节状态、种植方式、水分条件和周边土地利用，再讨论景观背后的劳动与资源投入。花期不是全年状态，整齐的植物排列也不一定意味着物种丰富；把观赏体验与生态观察结合，能避免只看外表的判断。'],
  园林观察: ['人文古迹','#8d9b83','园林可以被理解为组织行走与观看的空间。选择一段路径，依次记录水面、建筑、植物及视线变化，观察景物如何被遮挡、借用或重新显露。历史园林还需要区分原貌、修缮和当代管理。把平面地图与实际行走顺序对照，有助于理解有限面积为何能够带来层次丰富的体验。'],
  滨海观察: ['自然山水','#739f9e','海岸景观具有明显的动态性。观察时需记录潮汐与天气条件，再比较岸线、滩地和人类设施的位置。河流输沙、海浪及潮流共同参与塑造海岸，不同过程不能简单用一张静态照片解释。将地方观察与区域水系、海岸资料对照，可以理解沿海生产、生态保护和公共游憩的相互关系。'],
  民俗文化: ['人文古迹','#b09779','民俗与传说的价值并不只取决于能否作为历史事件证明。可以分别记录故事内容、传播方式及当地人的使用场景，再观察它如何进入节庆、建筑和日常生活。研究文化时需要区分传说、信俗与史实，也要避免把当代旅游设计误认为古代原貌；比较不同来源能保留文化理解的复杂性。'],
  水利工程: ['城市记忆','#7e969e','水利设施需要放在完整水系中理解。先辨认水从哪里来、向哪里去，再讨论堤坝、河道与调水设施如何改变流向和水位。局部工程的收益与影响可能跨越行政边界，因此需要比较上游、下游及不同季节的条件。将工程原理与周围土地利用联系起来，可以理解治理水环境的长期性。']
};
const sourceExtras = {
  '卞之琳艺术馆':['南通市政府：海门文化场馆','https://www.nantong.gov.cn/ntsrmzf/ntxw/content/aa577c3c-b28a-4183-b005-6a69855eaef8.html'],
  '江海博物馆':['南通市政府：江海文化展示','https://www.nantong.gov.cn/ntsrmzf/sxcz/content/a8f5e971-5457-4335-9666-208dc42f04ad.html'],
  '黄海湿地博物馆':['盐城行政审批局：旧站改造位置','https://ycsp.yancheng.gov.cn/art/2020/7/1/art_23900_3391525.html'],
  '东鸣湖':['盐城市水利局：响水幸福河湖','https://slj.yancheng.gov.cn/art/2025/8/14/art_1556_4347885.html'],
  '响水湖公园':['响水县政府：公园生态节点规划','https://www.xiangshui.gov.cn/module/download/downfile.jsp?classid=0&filename=6171166141384b1a99e71f06786c77fd.pdf'],
  '中国南北地理分界线标志园':['淮阴地名文化调研资料','https://zx.huaian.gov.cn/book/hyq2022.pdf'],
  '桂子山石柱林':['南京市体育局：桂子山地质景观','https://sports.nanjing.gov.cn/ztzl/njtyxfxcj/tyxx/202607/t20260714_5876703.html'],
  '苏中七战七捷纪念馆':['南通市文旅景区名录','https://ntcoop.nantong.gov.cn/ntgxhzs/bmfw/content/2c614a00-e3d7-4572-a7ae-e0eabfa3943a.html'],
  '水绘园':['南通市文旅景区名录','https://ntcoop.nantong.gov.cn/ntgxhzs/bmfw/content/2c614a00-e3d7-4572-a7ae-e0eabfa3943a.html'],
  '清晏园':['淮安市政府：志游淮安路线','https://www.huaian.gov.cn/col/16657_173466/art/o/17144928/17168795138812QF6mpAn.html']
};
const wiki = [...await read('scripts/research-south-wiki.json'),...await read('scripts/research-more-wiki.json')];
const wikiAliases = {'阳山碑材':'陽山碑材','徐霞客故居':'徐霞客故居及晴山堂石刻','惠山古镇':'惠山镇祠堂','甪直古镇':'甪直镇','同里古镇':'同里镇','黎里古镇':'黎里镇','沙溪古镇':'沙溪镇 (太仓市)','浏河古镇':'浏河镇','南山竹海':'天目湖南山竹海景区','淮海战役烈士纪念塔':'淮海战役纪念塔'};
const places = (await read('public/data/places.json')).filter(p => !p.id.startsWith('js-'));
for (const place of places) {
  const districts = regions.filter(r => r.properties.level === 'district' && r.properties.cityCode === place.cityCode && containsPoint(r.geometry,place.coordinates));
  assert.equal(districts.length,1,place.name);
  place.districtCode = districts[0].properties.code; place.districtName = districts[0].properties.name;
}
const sequence = new Map();
for (const point of matches) {
  const region = regions.find(r => r.properties.code === point.code), n = notes.get(point.name);
  assert.ok(n,point.name + ' 缺少知识卡'); assert.ok(point.boundaryNote || containsPoint(region.geometry,point.coordinates),point.name + ' 定位不在县区内');
  const [category,color,lesson] = themes[n.theme];
  const i = (sequence.get(point.code) || 0) + 1; sequence.set(point.code,i);
  const sources = [{title:point.url.includes('openstreetmap') ? 'OpenStreetMap：景点对象与位置（ODbL）' : point.url.includes('wikipedia') ? '维基百科：条目与地理位置' : '公开项目报告：景区经纬范围',url:point.url}];
  const page = wiki.find(p => p.title === (wikiAliases[point.name] || point.name) && p.pageid && !p.pageprops?.disambiguation);
  if (page) { const url = 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(page.title); if (!sources.some(s=>s.url===url)) sources.push({title:'维基百科：背景资料（请核对原条目引文）',url}); }
  const extra = sourceExtras[point.name]; if (extra) sources.push({title:extra[0],url:extra[1]});
  places.push({id:`js-${point.code}-${String(i).padStart(2,'0')}`,name:point.name,cityCode:region.properties.cityCode,cityName:region.properties.cityName,districtCode:point.code,districtName:region.properties.name,coordinates:point.coordinates,category,era:n.theme,summary:n.summary,knowledge:`${lesson}在${point.name}，可进一步思考：${n.question}`,question:n.question,color,model:'none',image:null,imageCredit:'尚未取得并核实可分发的实景照片。',sources,approximate:true,coordinatesSource:`${point.method}；${point.url}`,boundaryNote:point.boundaryNote,coordinatePurpose:'区域学习定位点，未核验游客入口，停用道路导航',contentScope:'原创简介与学习提示，不提供开放时间、门票或实时热度排名'});
}
assert.equal(new Set(places.map(p=>p.id)).size,places.length,'编号重复');
const coverage = regions.filter(r=>r.properties.level!=='province').map(r=>({code:r.properties.code,name:r.properties.name,level:r.properties.level,cityCode:r.properties.cityCode,cityName:r.properties.cityName,count:placesForRegion(places,r).length,places:placesForRegion(places,r).map(p=>({id:p.id,name:p.name}))}));
assert.ok(coverage.every(r=>r.count>=2),'必须每市和每县区至少两处');
for(const p of places) { assert.ok(p.summary.length>=60,p.name+' 简介不足60字'); assert.ok(p.knowledge.length>=100,p.name+' 缺少学习内容'); }
const manifest = await read('public/data/photo-sources.json'); manifest.missing = places.filter(p=>!p.image).map(p=>p.name);
await writeFile('public/data/places.json',JSON.stringify(places,null,2)+'\n');
await writeFile('public/data/photo-sources.json',JSON.stringify(manifest,null,2)+'\n');
await writeFile('public/data/coverage.json',JSON.stringify({checkedAt:new Date().toISOString(),method:'与网页共用 placesForRegion；市按 cityCode，县区按所属市及真实边界点在面内判断；仅明确记录 boundaryNote 的来源冲突条目采用报告县区归属',totalPlaces:places.length,coveredCities:coverage.filter(r=>r.level==='city'&&r.count>=2).length,coveredDistricts:coverage.filter(r=>r.level==='district'&&r.count>=2).length,regions:coverage},null,2)+'\n');
console.log(`已发布 ${places.length} 处景点；13 市、95 县区全部至少两处。`);
