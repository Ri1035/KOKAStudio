import { createEmptyBoard } from './board-model'
import { localDateKey, observeWriting, setBookGoal, shiftDateKey } from '../novel/progress'
import type { WritingProgressData } from '../novel/progress'
import { defaultLayoutFor } from './card-layout'
import type { WorkflowStage } from './writing-workflow'
import type {
  CanvasBoard,
  CanvasBoardEdge,
  CanvasBoardNode,
  CanvasEntityRef,
  CanvasEntityType,
} from './types'

export const DEMO_NOVEL_TITLE = '纸上港'
export const DEMO_MAIN_BOARD_NAME = '纸上港·故事总图'
export const DEMO_SECOND_BOARD_NAME = '纸上港·改写工作台'
export const LEGACY_DEMO_WORKSPACE_KEY = 'woc-demo-project-v1'

export const DEMO_CHARACTER_KEYS = ['shen', 'gu', 'lu', 'qin', 'mo'] as const
export const DEMO_EVENT_KEYS = [
  'letter', 'registry', 'blackout', 'auction', 'passenger', 'archive',
  'reunion', 'whale', 'covenant', 'reverse', 'dawn',
] as const
export const DEMO_TAG_KEYS = ['ensemble', 'mystery', 'main', 'turn', 'arc', 'editable'] as const
export const DEMO_ENTRY_KEYS = ['harbor', 'paper', 'lighthouse', 'shipyard', 'calendar', 'post'] as const
export const DEMO_VOLUME_KEYS = ['prologue', 'tide', 'names'] as const
export const DEMO_CHAPTER_KEYS = [
  'prologue', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'finale',
] as const

export type DemoCharacterKey = (typeof DEMO_CHARACTER_KEYS)[number]
export type DemoEventKey = (typeof DEMO_EVENT_KEYS)[number]
export type DemoTagKey = (typeof DEMO_TAG_KEYS)[number]
export type DemoEntryKey = (typeof DEMO_ENTRY_KEYS)[number]
export type DemoVolumeKey = (typeof DEMO_VOLUME_KEYS)[number]
export type DemoChapterKey = (typeof DEMO_CHAPTER_KEYS)[number]
export type DemoArtwork = Readonly<Record<string, string>>

export interface DemoEntityIds {
  characters: Record<DemoCharacterKey, number>
  events: Record<DemoEventKey, number>
  tags: Record<DemoTagKey, number>
  entries: Record<DemoEntryKey, number>
  volumes: Record<DemoVolumeKey, number>
  chapters: Record<DemoChapterKey, number>
  country: number
  novel: number
}

export interface DemoMentionSpec {
  entityType: CanvasEntityType
  key: DemoCharacterKey | DemoEventKey | DemoEntryKey | 'country'
}

export interface DemoCharacterSpec {
  key: DemoCharacterKey
  name: string
  aliases: string[]
  race: string
  occupation: string
  faction: string
  birthday: string
  height: string
  bio: string
  lifeStory: string
  custom: Record<string, string>
  tags: DemoTagKey[]
  avatarArt: string
  headerArt: string
  gallery: { art: string; caption: string }[]
  relations: { target: DemoCharacterKey; relation: string }[]
  relatedEntries: { target: DemoEntryKey; relation: string }[]
  paragraphs: string[]
}

export const DEMO_CHARACTERS: readonly DemoCharacterSpec[] = [
  {
    key: 'shen', name: '沈砚', aliases: ['小砚', '画岸人'], race: '人类', occupation: '见习测绘师',
    faction: '港务公所·测绘房', birthday: '1272-02-19', height: '171cm',
    bio: '能把记忆画成岸线，却唯独画不出母亲失踪那天的海。说话留半句，画图不留空白。',
    lifeStory: '在灯塔巷长大，十二岁进入测绘房。母亲留下的空白船籍把他引向潮下档案库。',
    custom: { 惯用手: '左手', 随身物: '七截铅笔', 人物命题: '记住是否等于占有' },
    tags: ['ensemble', 'main', 'arc'], avatarArt: 'portrait-shen', headerArt: 'header-shen',
    gallery: [{ art: 'gallery-dock', caption: '沈砚第一次画出会移动的岸线' }, { art: 'gallery-archive', caption: '潮下档案库的背影' }],
    relations: [{ target: 'gu', relation: '师徒' }, { target: 'lu', relation: '彼此托付' }, { target: 'qin', relation: '立场相左' }],
    relatedEntries: [{ target: 'paper', relation: '天赋媒介' }, { target: 'harbor', relation: '出生地' }],
    paragraphs: ['沈砚的测绘本从不写“大概”。每一扇窗、每一段系缆绳都有编号，只有母亲那一页始终空白。', '他后来才明白，空白不是缺失，而是有人把选择留给了他。'],
  },
  {
    key: 'gu', name: '顾潮生', aliases: ['顾船长', '老潮'], race: '人类', occupation: '退役引航员',
    faction: '白鸦邮局', birthday: '1239-09-03', height: '184cm',
    bio: '记得所有沉船的名字，却故意忘掉自己曾是港务公所的首席引航员。',
    lifeStory: '三十年前主持第一次熄灯，救下整港人，也把自己的名字从公开档案里划去。',
    custom: { 船名: '迟鸥号', 旧伤: '左耳听不见潮声', 人物命题: '赎罪能否成为新的命令' },
    tags: ['ensemble', 'mystery'], avatarArt: 'portrait-gu', headerArt: 'header-gu',
    gallery: [{ art: 'gallery-lighthouse', caption: '顾潮生守着熄灭的灯塔' }, { art: 'gallery-post', caption: '白鸦邮局的旧船长' }],
    relations: [{ target: 'shen', relation: '师徒' }, { target: 'mo', relation: '旧友' }, { target: 'qin', relation: '旧部' }],
    relatedEntries: [{ target: 'lighthouse', relation: '旧任看守' }, { target: 'post', relation: '藏身之所' }],
    paragraphs: ['顾潮生把航线写在烟盒背面，写完就烧。他说真正的引航员不该让一张图替活人做决定。', '他教沈砚的第一件事不是辨认星位，而是向每一艘离港的船道别。'],
  },
  {
    key: 'lu', name: '陆葵', aliases: ['葵姐'], race: '人类', occupation: '修船匠',
    faction: '纸上船坞', birthday: '1267-06-11', height: '176cm',
    bio: '专治“不可能修好”：漏水的船、褪色的名字、以及不肯求助的人。',
    lifeStory: '出身东埠木工家庭，在船难后改建纸上船坞，让没有船籍的人也能出海。',
    custom: { 工具: '鱼骨刨', 信条: '先补能补的', 人物命题: '修补是否意味着恢复原样' },
    tags: ['ensemble', 'arc'], avatarArt: 'portrait-lu', headerArt: 'header-lu',
    gallery: [{ art: 'gallery-dock', caption: '陆葵的浮动船台' }, { art: 'gallery-rain', caption: '雨市里的纸伞铺' }],
    relations: [{ target: 'shen', relation: '彼此托付' }, { target: 'mo', relation: '义姐妹' }, { target: 'gu', relation: '修船债主' }],
    relatedEntries: [{ target: 'shipyard', relation: '经营者' }, { target: 'paper', relation: '改良者' }],
    paragraphs: ['陆葵不认“报废”两个字。她把碎船板拆开，纹理朝向一改，就能成为另一艘船的肋骨。', '她最怕的不是船沉，而是岸上的人先认定谁不值得被救。'],
  },
  {
    key: 'qin', name: '秦渺', aliases: ['秦关员'], race: '人类', occupation: '船籍审查官',
    faction: '港务公所·船籍司', birthday: '1261-12-28', height: '168cm',
    bio: '相信秩序是一座不漏水的堤坝，直到发现堤坝由被删去的名字砌成。',
    lifeStory: '凭出色记忆力进入船籍司，是熄灯公约最坚决的执行者，也是第一位公开反对它的人。',
    custom: { 印章: '蓝鲸铜印', 弱点: '无法记住梦境', 人物命题: '规则应该先保护谁' },
    tags: ['turn', 'arc'], avatarArt: 'portrait-qin', headerArt: 'header-qin',
    gallery: [{ art: 'gallery-archive', caption: '秦渺核对双重船籍' }, { art: 'gallery-rain', caption: '雨市竞价的监察人' }],
    relations: [{ target: 'shen', relation: '从对立到同盟' }, { target: 'gu', relation: '旧上司' }, { target: 'mo', relation: '线人' }],
    relatedEntries: [{ target: 'harbor', relation: '供职机构' }, { target: 'calendar', relation: '公约维护者' }],
    paragraphs: ['秦渺能背出每一艘合法船只的吃水线，却从未问过没有船籍的人怎样靠岸。', '她第一次伪造批文时，手没有抖；真正让她害怕的是，那张批文救下的人比旧制度一年救下的还多。'],
  },
  {
    key: 'mo', name: '莫铃', aliases: ['铃铛', '白鸦掌柜'], race: '潮灵', occupation: '邮差与情报商',
    faction: '白鸦邮局', birthday: '1270-04-01', height: '159cm',
    bio: '经营无人认领的信，也从邮票背面读出另一座港的天气。',
    lifeStory: '随一场逆潮来到纸上港，能在平行世界线之间投递一封且仅一封信。',
    custom: { 信袋: '二十七格', 禁区: '不拆自己的信', 人物命题: '知道另一种人生是否更幸福' },
    tags: ['mystery', 'editable'], avatarArt: 'portrait-mo', headerArt: 'header-mo',
    gallery: [{ art: 'gallery-post', caption: '莫铃与白鸦分拣台' }, { art: 'gallery-lighthouse', caption: '等待逆潮的邮差' }],
    relations: [{ target: 'lu', relation: '义姐妹' }, { target: 'gu', relation: '旧友' }, { target: 'qin', relation: '秘密线人' }],
    relatedEntries: [{ target: 'post', relation: '掌柜' }, { target: 'calendar', relation: '逆潮观察者' }],
    paragraphs: ['莫铃的店里没有“查无此人”，只有“尚未寄到”。她把无法投递的信按潮汐分类，而不是按年份。', '她始终留着一封写给自己的信，因为拆开后，其余世界线里的莫铃就会少一种可能。'],
  },
]

export interface DemoEventSpec {
  key: DemoEventKey
  title: string
  time: string
  endTime?: string
  location: string
  summary: string
  characters: DemoCharacterKey[]
  relations: { target: DemoEventKey; relation: string }[]
  tags: DemoTagKey[]
  worldlines: string[]
  narrative: { act: 1 | 2 | 3; chapter: string; beat: string; order: number; tension: number; emotion: number }
  custom: Record<string, string>
  headerArt: string
  paragraphs: string[]
}

export const DEMO_EVENTS: readonly DemoEventSpec[] = [
  { key: 'letter', title: '雾中收信', time: '1294-03-12', location: '白鸦邮局', summary: '沈砚收到母亲十二年前写下、地址却是明天的信。', characters: ['shen', 'mo'], relations: [{ target: 'registry', relation: '信纸引出船籍' }], tags: ['main', 'mystery'], worldlines: ['main'], narrative: { act: 1, chapter: '序章·寄往明天的信', beat: '激励事件', order: 1, tension: 24, emotion: 12 }, custom: { 线索: '邮戳晚了一天', 视角: '沈砚' }, headerArt: 'event-fog', paragraphs: ['雾把码头缩成一间屋子，信却从屋子外寄来。', '莫铃认得那种邮戳：只有尚未发生的天气才会留下。'] },
  { key: 'registry', title: '空白船籍', time: '1294-03-13', endTime: '1294-03-14', location: '港务公所', summary: '一艘没有名字的船靠岸，所有登记笔同时写不出字。', characters: ['shen', 'qin'], relations: [{ target: 'blackout', relation: '触发灯灭' }, { target: 'auction', relation: '船籍流入雨市' }], tags: ['main', 'turn'], worldlines: ['main', 'paper-parallel'], narrative: { act: 1, chapter: '第一章·没有名字的船', beat: '进入未知', order: 2, tension: 38, emotion: -8 }, custom: { 船号: '零', 风险: '登记即遗忘' }, headerArt: 'event-fog', paragraphs: ['空白船籍每天多出一页，记载一个尚未被港城遗忘的人。', '秦渺下令封档，沈砚却偷偷留下拓片。'] },
  { key: 'blackout', title: '灯塔第一次熄灭', time: '1294-04-02', location: '北堤灯塔', summary: '灯塔熄灭七分钟，港内所有影子脱离主人。', characters: ['shen', 'gu'], relations: [{ target: 'archive', relation: '影子指向地下' }], tags: ['turn', 'mystery'], worldlines: ['main'], narrative: { act: 1, chapter: '第二章·七分钟黑夜', beat: '第一次代价', order: 3, tension: 55, emotion: -30 }, custom: { 持续: '七分钟', 失踪物: '影子' }, headerArt: 'event-storm', paragraphs: ['灯灭之后，船只仍然安全，因为海底伸出许多纸做的手托住它们。', '顾潮生承认，这不是灯塔第一次熄灭，只是第一次有人记得。'] },
  { key: 'auction', title: '雨市竞价', time: '1294-04-18', location: '东埠雨市', summary: '买家不用钱币，而用一段愿意交出的记忆竞标。', characters: ['lu', 'mo', 'qin'], relations: [{ target: 'passenger', relation: '拍下乘客名单' }], tags: ['ensemble'], worldlines: ['main'], narrative: { act: 1, chapter: '第三章·记忆的价钱', beat: '盟友集结', order: 4, tension: 48, emotion: 20 }, custom: { 拍品: '无人认领的童年', 成交价: '一场夏雨' }, headerArt: 'event-fog', paragraphs: ['陆葵用一次失败换回半张船图，莫铃则用一封死信换来买家名单。', '秦渺第一次发现，合法的交易也可以把一个人拆得不剩名字。'] },
  { key: 'passenger', title: '失名的乘客', time: '1294-05-06', location: '纸上船坞', summary: '众人救下一名从空白船走下来的孩子，他只能回答“还没轮到我”。', characters: ['shen', 'lu', 'qin'], relations: [{ target: 'archive', relation: '寻找原名' }, { target: 'reunion', relation: '平行港的分岔' }], tags: ['main', 'arc'], worldlines: ['main', 'paper-good', 'paper-bad'], narrative: { act: 2, chapter: '第四章·还没轮到我', beat: '中点抉择', order: 5, tension: 63, emotion: -22 }, custom: { 暂名: '小满', 分叉: '是否替他命名' }, headerArt: 'event-dawn', paragraphs: ['陆葵给孩子取名小满，名字让他拥有了影子，也让档案库开始追赶他。', '向好线里众人公开他的名字；崩坏线里秦渺把他重新藏进空白页。'] },
  { key: 'archive', title: '潮下档案库', time: '1294-06-21', endTime: '1294-06-22', location: '港底负三层', summary: '退潮露出地下书库，沈砚找到整座城市被改写的底稿。', characters: ['shen', 'gu', 'qin'], relations: [{ target: 'covenant', relation: '发现熄灯公约' }], tags: ['mystery', 'turn'], worldlines: ['main', 'paper-bad'], narrative: { act: 2, chapter: '第五章·潮下书库', beat: '真相揭露', order: 6, tension: 76, emotion: -48 }, custom: { 水位: '负三米', 底稿: '十二年前同一场海难' }, headerArt: 'event-storm', paragraphs: ['每座书架都是一条被放弃的街道，每本册子都住着不再存在的人。', '顾潮生的名字在第一页，职务是“删改执行人”。'] },
  { key: 'reunion', title: '双港重逢', time: '1294-07-09', location: '镜面锚地', summary: '平行港的莫铃抵达，带来一座从未实行熄灯公约的城市。', characters: ['mo', 'lu', 'shen'], relations: [{ target: 'whale', relation: '唤醒纸鲸' }], tags: ['ensemble', 'editable'], worldlines: ['main', 'paper-parallel'], narrative: { act: 2, chapter: '第六章·另一个没有熄灯的港', beat: '对照世界', order: 7, tension: 58, emotion: 42 }, custom: { 来信: '只有一封', 差异: '那座港记得所有海难' }, headerArt: 'event-dawn', paragraphs: ['另一个莫铃没有开邮局，而是一座公共记忆馆的馆员。', '她并不更幸福，只是证明痛苦不是维持秩序的唯一燃料。'] },
  { key: 'whale', title: '纸鲸跃港', time: '1294-08-15', location: '中央水道', summary: '由废弃信纸组成的巨鲸跃出水面，把失落名字撒满全城。', characters: ['shen', 'lu', 'mo'], relations: [{ target: 'covenant', relation: '迫使公所谈判' }], tags: ['main', 'turn'], worldlines: ['main', 'paper-good'], narrative: { act: 2, chapter: '第七章·满城都是名字', beat: '反攻开始', order: 8, tension: 82, emotion: 65 }, custom: { 长度: '一百二十米', 材料: '未投递信件' }, headerArt: 'event-dawn', paragraphs: ['纸鲸没有撞坏任何屋顶，只把名字贴在每个人的门上。', '有人第一次知道自己曾有一个姐姐，也有人决定把名字还回去。'] },
  { key: 'covenant', title: '熄灯公约', time: '1294-09-03', location: '港务公所大厅', summary: '秦渺公开旧约，港民投票决定灯塔是否继续吞噬记忆。', characters: ['qin', 'gu', 'shen'], relations: [{ target: 'reverse', relation: '引发最后的逆潮' }], tags: ['main', 'turn'], worldlines: ['main', 'paper-bad'], narrative: { act: 3, chapter: '第八章·把灯交给谁', beat: '公开对峙', order: 9, tension: 88, emotion: -12 }, custom: { 表决: '不记名但记存在', 反对者: '旧船籍司' }, headerArt: 'event-storm', paragraphs: ['秦渺把自己的印章放在桌上，意味着每一次表决都能追溯到她。', '公约没有被立刻撕毁，因为港民需要先学会承担记得的代价。'] },
  { key: 'reverse', title: '逆潮之夜', time: '1294-10-27', endTime: '1294-10-28', location: '北堤外海', summary: '海水向昨日退去，众人只有一夜决定保留哪一种港城。', characters: ['shen', 'gu', 'lu', 'qin', 'mo'], relations: [{ target: 'dawn', relation: '汇入最终选择' }], tags: ['main', 'mystery'], worldlines: ['main', 'paper-reverse', 'paper-bad'], narrative: { act: 3, chapter: '终章·纸上黎明', beat: '高潮', order: 10, tension: 100, emotion: -60 }, custom: { 时限: '一次潮差', 禁止: '替他人选择遗忘' }, headerArt: 'event-storm', paragraphs: ['莫铃终于拆开写给自己的信，里面只有一句：别把另一种人生当成答案。', '顾潮生走向灯塔，沈砚却抢先把空白船籍铺开，让每个人亲手写下去留。'] },
  { key: 'dawn', title: '纸上黎明', time: '1294-11-01', location: '全线·北堤灯塔', summary: '灯塔改为记忆交换所，向好线汇回主线，新船籍写下第一行。', characters: ['shen', 'gu', 'lu', 'qin', 'mo'], relations: [], tags: ['main', 'arc', 'editable'], worldlines: ['main', 'paper-good', 'paper-parallel', 'paper-reverse'], narrative: { act: 3, chapter: '终章·纸上黎明', beat: '收束与新平衡', order: 11, tension: 36, emotion: 82 }, custom: { 新制度: '共享记忆', 汇合: '向好线并入主线' }, headerArt: 'event-dawn', paragraphs: ['灯没有再亮成一束命令，而变成许多扇窗里不同的光。', '小满在新船籍上写下自己的名字，笔划歪斜，却没有被海水抹掉。'] },
]

export interface DemoEntrySpec {
  key: DemoEntryKey
  title: string
  category: string
  summary: string
  coverArt: string
  custom: Record<string, string>
  tags: DemoTagKey[]
  relations: { target: DemoEntryKey; relation: string }[]
  paragraphs: string[]
}

export const DEMO_ENTRIES: readonly DemoEntrySpec[] = [
  { key: 'harbor', title: '港务公所', category: '组织', summary: '管理船籍、灯务与潮讯的机构，也是旧公约的执行者。', coverArt: 'entry-harbor', custom: { 成立: '1180', 公开职责: '维持港航', 隐秘职责: '删改海难档案' }, tags: ['mystery'], relations: [{ target: 'lighthouse', relation: '管辖' }, { target: 'calendar', relation: '制定雨潮历' }], paragraphs: ['公所大厅的钟永远慢半刻，好让每一艘船都来得及补办手续。这个善意后来成为拖延真相的借口。', '测绘房、船籍司与灯务司共用一枚港印，但三者的档案从不互相开放。'] },
  { key: 'paper', title: '潮汐纸', category: '器物', summary: '受潮后显出被删文字的纸，使用者的某段记忆会成为墨迹。', coverArt: 'entry-paper', custom: { 原料: '灯塔苔与旧船浆', 禁忌: '不可代写他人姓名', 保存: '离潮封存' }, tags: ['mystery', 'editable'], relations: [{ target: 'shipyard', relation: '造船材料' }, { target: 'post', relation: '特殊信纸' }], paragraphs: ['潮汐纸不是预言工具，它只显示“曾经被写下又被人否认”的内容。', '陆葵改良了纸浆，让书写者可以保留记忆副本，代价由一座城共同承担。'] },
  { key: 'lighthouse', title: '北堤灯塔', category: '地点', summary: '灯光通过吞没一段公共记忆来稳定港城边界。', coverArt: 'entry-lighthouse', custom: { 灯芯: '无名船籍', 守灯人: '顾潮生（旧任）', 新用途: '记忆交换所' }, tags: ['main', 'turn'], relations: [{ target: 'harbor', relation: '隶属' }, { target: 'calendar', relation: '依逆潮点灯' }], paragraphs: ['灯塔有十二级没有编号的台阶，每一级对应一次被抹去的海难。', '终章后，灯室不再只有一名看守，而是每天由不同港民轮流讲述一段记忆。'] },
  { key: 'shipyard', title: '纸上船坞', category: '地点', summary: '接纳无船籍者的开放船坞，船体可以随记忆改变形状。', coverArt: 'entry-shipyard', custom: { 经营者: '陆葵', 规矩: '先救人就补手续', 船台: '七座浮台' }, tags: ['ensemble', 'editable'], relations: [{ target: 'paper', relation: '改良纸浆' }, { target: 'post', relation: '共用暗渠' }], paragraphs: ['船坞不收“建造许可证”，只收一份由两名港民签名的靠岸担保。', '每艘修好的船都会保留一块旧船板，提醒乘客它不是凭空获得第二次生命。'] },
  { key: 'calendar', title: '雨潮历', category: '制度', summary: '以潮差而非月份安排港城事务的历法，标出可投递跨线信件的逆潮。', coverArt: 'entry-calendar', custom: { 一年: '十三潮', 禁航: '无名潮', 逆潮: '十月末' }, tags: ['mystery'], relations: [{ target: 'post', relation: '决定邮路' }, { target: 'lighthouse', relation: '决定灯期' }], paragraphs: ['雨潮历没有星期日，只有“留岸日”。这一天所有官方档案停止改写。', '莫铃在历书边缘记录另一座港的天气，那些小字构成平行线的坐标。'] },
  { key: 'post', title: '白鸦邮局', category: '组织', summary: '接收无法投递之信的小店，也是跨世界线唯一的通信节点。', coverArt: 'entry-post', custom: { 掌柜: '莫铃', 规则: '跨线只寄一封', 暗号: '白鸦倒悬' }, tags: ['ensemble', 'mystery'], relations: [{ target: 'shipyard', relation: '共用暗渠' }, { target: 'calendar', relation: '依照逆潮投递' }], paragraphs: ['邮局二十七格信柜中，最后一格没有门牌，专门放寄件人不敢承认的信。', '白鸦并不送信，它们只负责把被海风吹散的地址叼回来。'] },
]

export const DEMO_TAGS: readonly { key: DemoTagKey; name: string; category: string }[] = [
  { key: 'ensemble', name: '港口群像', category: '角色' },
  { key: 'mystery', name: '潮汐谜团', category: '线索' },
  { key: 'main', name: '主线', category: '叙事' },
  { key: 'turn', name: '关键转折', category: '叙事' },
  { key: 'arc', name: '人物弧光', category: '角色' },
  { key: 'editable', name: '可改写', category: '示例' },
]

export const DEMO_PERIODS = [
  { name: '静默潮期', startTime: '1260-01-01', endTime: '1279-12-31', color: 'var(--oc-accent-5)' },
  { name: '开港年代', startTime: '1280-01-01', endTime: '1293-12-31', color: 'var(--oc-accent-3)' },
  { name: '纸潮纪元', startTime: '1294-01-01', endTime: '1320-12-31', color: 'var(--oc-accent-1)' },
] as const

export interface DemoVolumeSpec { key: DemoVolumeKey; title: string; summary: string }
export const DEMO_VOLUMES: readonly DemoVolumeSpec[] = [
  { key: 'prologue', title: '序卷·未寄出的地址', summary: '一封越过年月的信，让沈砚重新看向空白。' },
  { key: 'tide', title: '第一卷·潮水记得', summary: '第一章至第四章：船籍、灯塔与记忆交易。' },
  { key: 'names', title: '第二卷·把名字写回来', summary: '第五章至第八章与终章：真相、公共选择和另一种黎明。' },
]

export interface DemoChapterSpec {
  key: DemoChapterKey
  title: string
  volume: DemoVolumeKey
  stage: WorkflowStage
  outline: string
  goal: string
  beats: string
  pov: string
  foreshadow: string
  paragraphs: string[]
  mentions: DemoMentionSpec[]
}

export const DEMO_CHAPTERS: readonly DemoChapterSpec[] = [
  {
    key: 'prologue', title: '序章·寄往明天的信', volume: 'prologue', stage: 'final',
    outline: '雾晨收到迟到十二年的信；沈砚决定查清明日地址。', goal: '用不可能的来信建立“纸能保存被删现实”的规则。', beats: '雾中邮局→认出母亲笔迹→明日邮戳→空白船靠岸。', pov: '沈砚，限知第三人称。', foreshadow: '邮戳的蓝色与北堤旧灯相同；莫铃不拆自己的信。',
    mentions: [{ entityType: 'character', key: 'shen' }, { entityType: 'character', key: 'mo' }, { entityType: 'world', key: 'post' }],
    paragraphs: [
      '雾是在凌晨四点越过北堤的。它先盖住吊机的铁臂，再盖住船篷，最后把白鸦邮局门口那盏灯收成一粒黄豆。沈砚抵达时，莫铃正把一封信放进二十七格信柜的最后一格。',
      '“你的。”她说。信封上没有邮票，只有一道被盐水浸过的蓝线。沈砚认得母亲的字：横画总向右上方挑，像船离岸时昂起的头。可母亲已经在十二年前那场无名海难里失踪，连遗体都没被港务公所登记。',
      '他把信翻过来，呼吸停了一下。寄出日期是昨天，投递地址却写着“明日，北堤，尚未命名之船”。莫铃用指尖压住柜门，告诉他这封信今天早上才出现，柜锁没有动过，白鸦也没有出去。',
      '信里只有一句话：别让他们替你决定忘掉谁。沈砚读完两遍，纸面上的字便淡了，像退潮时从沙里缩回去的水。他立刻取出七截铅笔，把笔划描在测绘本上；这一次，他不允许那一页继续空白。',
      '北堤尽头传来汽笛。雾散开一道缝，一艘没有旗、没有船名、没有吃水记号的船正慢慢靠岸。它每靠近一寸，沈砚测绘本上的岸线就向后退一寸，仿佛纸上港也在给它让路。',
      '莫铃把空信封折成一只白鸦，放在窗台。“信只负责寄到，”她说，“回信要你自己活出来。”沈砚没有回答。他已经朝那艘船跑去，鞋底踩碎的每一条倒影，都在雾里短暂地写出同一个名字。',
    ],
  },
  {
    key: 'one', title: '第一章·没有名字的船', volume: 'tide', stage: 'final',
    outline: '空白船籍让登记失效；沈砚与秦渺第一次正面对立。', goal: '让主角的天赋与船籍司的规则相撞。', beats: '封港→登记笔失效→秦渺搜船→沈砚拓印空白页。', pov: '沈砚与秦渺交替，保持信息差。', foreshadow: '空白页不是无字，而是在等一个被删去的人。',
    mentions: [{ entityType: 'event', key: 'registry' }, { entityType: 'character', key: 'qin' }, { entityType: 'world', key: 'harbor' }],
    paragraphs: [
      '港务公所的登记大厅有四十支笔。它们共用一座铜墨池，平时写船名时各自安静，那天却像约好似的，在纸面留下同样透明的湿痕。秦渺逐支试过去，直到第四十支，也只写出一个正在消失的“零”。',
      '“封港，船上的人一个也别放走。”她合上审查簿。门外的搬运工立刻放下货箱，缆绳被换成双扣。秦渺做这些时没有提高声音，仿佛只要把程序念得足够准确，那艘船就会重新获得名字。',
      '沈砚站在人群后，看见船舷上有一小块旧漆。他把纸贴上去，用铅笔侧锋轻轻擦过。漆下浮出的不是字，而是一张张脸的轮廓：老人、孩子、抱着门板的母亲。每一张脸都在他收笔前淡去。',
      '秦渺抓住他的手腕。“未经许可拓印船体，按偷改船籍处理。”沈砚反问，若一艘船从未被允许存在，偷改的究竟是船籍，还是他们共同相信的那套现实。大厅里很静，连墨池冒泡的声音都听得见。',
      '他们争执时，船舱里走出一个披灰毯的孩子。没有人看见他怎样穿过封锁线。他站在日光下，脚下没有影子，手里攥着半张被撕掉的乘客名单。名单上的第一个名字，正是沈砚母亲。',
      '秦渺没有立即命人带走孩子。这个迟疑只有一瞬，却被沈砚画进了本子。他在旁边注了一行小字：堤坝出现了第一道不是由水冲出的裂缝。',
    ],
  },
  {
    key: 'two', title: '第二章·七分钟黑夜', volume: 'tide', stage: 'final',
    outline: '北堤灯灭，影子离身；顾潮生承认旧灯约。', goal: '把个人谜案扩大为全港共同承担的历史。', beats: '灯灭→影子出走→纸手托船→顾潮生吐露旧任身份。', pov: '沈砚；结尾短暂切顾潮生。', foreshadow: '海底纸手由未寄出的信折成；七分钟对应七级无编号台阶。',
    mentions: [{ entityType: 'event', key: 'blackout' }, { entityType: 'character', key: 'gu' }, { entityType: 'world', key: 'lighthouse' }],
    paragraphs: [
      '灯塔熄灭前，顾潮生正在修一只漏雨的邮袋。他忽然把针扎进桌面，叫沈砚数七下。第一下，光从海面消失；第二下，所有窗玻璃变黑；第三下，沈砚看见自己的影子从鞋边站起来，朝北堤走去。',
      '港里没有立刻响起惊叫。人们先是伸手去抓地上的黑影，抓空后才明白发生了什么。卖鱼人的影子拖着空网，小孩的影子抱着不存在的书，四十名船籍司卫队的影子则整齐转向公所，像一支终于不再服从的队伍。',
      '第五下，外海传来船骨断裂的巨响。灯灭让雾里的船失去方位，可海面并没有把它们吞下去。无数苍白的纸手从水下升起，托住龙骨。那些手腕上系着褪色邮线，每一只都写着“未送达”。',
      '第七下结束，灯光重新落下。影子跌跌撞撞回到各自主人脚边，唯独顾潮生的影子没有回来。他像早已知道结果，把邮袋交给沈砚，说里面有一套潮下档案库的钥匙，还有一张不能给公所看见的名单。',
      '“十二年前也灭过一次？”沈砚问。顾潮生摇头。“不是十二年前一次。是每隔一段时间就一次。你记得的那次，只是他们没来得及删干净。”他说完摸了摸左耳，那里听不见潮声，却能听见纸张在水下展开。',
      '当夜，沈砚测绘本上的北堤多出一道向下的阶梯。阶梯没有起点，终点写着他的母亲曾经使用过的笔名。沈砚第一次怀疑，母亲不是死于海难，而是死于全城对海难的遗忘。',
    ],
  },
  {
    key: 'three', title: '第三章·记忆的价钱', volume: 'tide', stage: 'revise',
    outline: '雨市以记忆交易，三位盟友各付代价取得线索。', goal: '展示不同人物对“放弃记忆”的估值。', beats: '进入雨市→陆葵竞拍→莫铃验信→秦渺拒绝用私人记忆付款。', pov: '陆葵为主，兼顾群像。', foreshadow: '拍卖师收走的名字会成为档案库的书架标签。',
    mentions: [{ entityType: 'event', key: 'auction' }, { entityType: 'character', key: 'lu' }, { entityType: 'world', key: 'paper' }],
    paragraphs: [
      '雨市只在雨最大的时辰开门。摊位不是沿街排列，而是浮在一层薄水上；买家要先把伞收起，让雨淋湿后颈，证明自己带来了一段真记忆。陆葵走进去时，闻到新刨木头和旧泪水的味道。',
      '拍卖师举起半张船图，开价是一段“最无用的失败”。陆葵想到自己十九岁造沉的第一艘船，想到师父说木纹也有脾气。她把那双手第一次被刨刀划开的痛交了出去，换回船图，却发现掌心伤口还在，故事已经想不起来。',
      '莫铃没有用记忆。她交出一封从未寄出的道歉信，让拍卖师读收件人的名字。那人刚被念出，摊位下就浮起一枚旧门牌，门牌背面刻着潮下档案库的入口。莫铃收回空信封，脸色比雨还白。',
      '轮到秦渺，拍卖师要她用童年换乘客名单。她拒绝了，转而摘下蓝鲸铜印，按下一份临时监察令：这场交易从此必须让卖方知道自己卖出了什么。雨市第一次出现明确标价，人群哗然，许多买家反而退了出去。',
      '陆葵看着她，忽然明白秦渺并非只会说“不”。她只是过去从未站在账本的另一侧。三个人在雨里拼起船图、门牌与名单，缺口恰好组成一个孩子的轮廓。',
      '离开前，陆葵买回一小包无人要的失败。她说船坞用得着。莫铃问她连内容都不知道，买回去做什么。陆葵把纸包系在腰上：“铺台阶。省得后来的人一失败，就以为脚下没有路。”',
    ],
  },
  {
    key: 'four', title: '第四章·还没轮到我', volume: 'tide', stage: 'review',
    outline: '陆葵给孩子取名，引发档案库追索；各世界线首次分岔。', goal: '让善意产生真实代价，并打开向好/崩坏分支。', beats: '安置孩子→临时名字→影子出现→书架追来→公开或藏匿的选择。', pov: '秦渺，突出规则内救助与公开抗命的差异。', foreshadow: '小满画出的两条街分别通向灯塔与潮下书库。',
    mentions: [{ entityType: 'event', key: 'passenger' }, { entityType: 'character', key: 'lu' }, { entityType: 'character', key: 'qin' }, { entityType: 'world', key: 'shipyard' }],
    paragraphs: [
      '孩子在纸上船坞睡了两天，醒来后会把每只杯子都转向同一个方向。他问什么都说“还没轮到我”，仿佛有一支看不见的队伍排在身上。陆葵没有追问，只给他盛了第三碗鱼汤，问他想不想有个临时的名字。',
      '“小满。”她说，“不是丰收那个满，是碗快满了，先别急着端。”孩子跟着念了一遍。第二遍时，他脚下慢慢积出一小片影子；第三遍，船坞外所有潮汐纸同时翻动，像一群被惊起的白鸟。',
      '秦渺带来临时居留文书，却发现姓名一栏无论写什么都会渗出黑水。名字正在把他登记进现实，也在把他的位置告诉潮下档案库。秦渺第一次把自己的铜印按在空白处：“先保人，手续我补。”',
      '午夜，港底升起一排排书架。它们沿水道向船坞移动，每一格都贴着被删掉的名字。小满躲进陆葵刚修好的船腹，手里握着粉笔，在船板上画出两条街：一条挤满开门的人，一条没有窗。',
      '沈砚主张把名字公开，让全港共同记住他；秦渺担心这样会让孩子成为政治旗帜。陆葵擦掉船板上的第二条街，只保留第一笔：“别替他选。问他想让谁知道。”',
      '小满把粉笔递给她，说：“先让明天的我知道。”这一句成为所有世界线的分岔。向好线里，他们敲响沿街的门；崩坏线里，公所提前封港；而在主线上，他们只争取到七天，去找一份能让孩子自己签署的档案。',
    ],
  },
  {
    key: 'five', title: '第五章·潮下书库', volume: 'names', stage: 'draft',
    outline: '三人潜入档案库，发现顾潮生与海难删改史。', goal: '揭出 systemic 真相，不让反派简化为单个恶人。', beats: '逆流下潜→书架街道→母亲底稿→顾潮生旧职→选择带走原册或目录。', pov: '沈砚，加入顾潮生回避式对白。', foreshadow: '目录比原册更重，因为每个名字都连着现实中的一个人。',
    mentions: [{ entityType: 'event', key: 'archive' }, { entityType: 'character', key: 'gu' }, { entityType: 'country', key: 'country' }],
    paragraphs: [
      '退潮后的港底没有泥，只有一层压得很平的纸。沈砚每走一步，脚下就响起翻页声。顾潮生用钥匙打开负三层，门后不是房间，而是一条向远处延伸的街；两旁书架像房屋，窗口亮着被删掉的人生。',
      '秦渺认出其中一条街是十二年前海难的发生地。她记得官方报告只有七名遇难者，这里却排着七百本册子。每本封面都写着完整住址，屋内还有没晾完的衣服和一顿没吃完的饭。',
      '沈砚在最深处找到母亲的底稿。她没有遇难，而是在第一次删改时拒绝签名，被从公共记录里降成“空白”。底稿最后一页留着她的选择：把自己的名字拆成许多地址，藏进此后寄出的每一封信。',
      '顾潮生没有为自己辩解。他承认当年以为删掉灾难的细节，就能让幸存者继续生活；后来发现每一次删除都要借走另一段记忆，最终连为什么点灯也无人说得清。他退休不是赎罪，只是把钥匙藏得更远。',
      '秦渺伸手要取原册，书架立刻合拢，像一排咬紧的牙。沈砚阻止她，把测绘本展开成一张长纸，抄下整个目录。原册能证明一场旧案，目录却能让现在的人找到失散的亲人。',
      '他们离开的时候，潮水已经追到膝弯。顾潮生留在最后，把自己那本册子抽出来塞进灯芯。火光一闪，北堤所有影子都停了一瞬。他说这不是还清，只是终于把自己的名字也放进该承担后果的名单。',
    ],
  },
  {
    key: 'six', title: '第六章·另一个没有熄灯的港', volume: 'names', stage: 'context',
    outline: '平行莫铃来访，展示另一制度及其代价，打破唯一解。', goal: '用平行线证明选择真实存在，同时避免廉价乌托邦。', beats: '镜面锚地→两个莫铃相见→公共记忆馆→另一场冲突→只寄一封信。', pov: '莫铃，双份内心活动需用动作区分。', foreshadow: '公共记忆馆的纸鲸骨架与废信材料相同。',
    mentions: [{ entityType: 'event', key: 'reunion' }, { entityType: 'character', key: 'mo' }, { entityType: 'world', key: 'calendar' }],
    paragraphs: [
      '镜面锚地没有倒影，只有另一片天空。另一个莫铃从那里走下来，穿深灰制服，胸前挂着公共记忆馆的铜牌。两个人隔着一步互相打量，像看见一封地址相同、内容却完全不同的信。',
      '那座港从未实行熄灯公约。每次海难后，幸存者把记忆放进公共馆，由愿意的人轮流借阅。悲伤没有消失，只是不再压在同一些人身上。街道因此保留了许多真实名字，连最窄的巷子都不肯用数字代替。',
      '沈砚以为找到了答案，另一个莫铃却带他们去看馆后的争论。有人拒绝公开亲人的最后一日，有人借记忆逃避自己的生活，还有人要求把痛苦定为义务。没有灯塔吞噬，并不意味着人就不会伤害彼此。',
      '陆葵注意到馆中央悬着一副鲸骨，骨片全由旧信纸拼成。她摸了摸接缝，发现这里的人把无法共享的私人记忆折成骨架，让公共叙述仍有可以停靠的身体。',
      '分别时，两个莫铃只能各寄一封信。本地的莫铃写“别拆那封给自己的信”，另一个写“记得把门牌还给别人”。她们没有拥抱，只交换了信袋的背带，像交换一小段可以承受的人生。',
      '镜面合拢前，沈砚把测绘本翻给另一个港看。他原以为对岸会复制出更完整的图，纸面却只出现一句：不要把我们画成你们的结局。沈砚点头，把那一页留成了有意图的白。',
    ],
  },
  {
    key: 'seven', title: '第七章·满城都是名字', volume: 'names', stage: 'blueprint',
    outline: '纸鲸携失落名字出现，私人创伤转为公共议题。', goal: '把揭秘推进到全港可见、无法撤回的公共事件。', beats: '信纸聚集→纸鲸跃港→门牌落名→不同居民回应→公所被迫谈判。', pov: '多视角群像，主线仍跟沈砚。', foreshadow: '有人主动归还名字，为终章自愿交换铺垫。',
    mentions: [{ entityType: 'event', key: 'whale' }, { entityType: 'character', key: 'shen' }, { entityType: 'world', key: 'paper' }],
    paragraphs: [
      '第一封信从邮局窗口飞出时，没人抬头。第一百封掠过雨市，买家才开始收摊。到了正午，满城废信沿排水沟汇成一条白色河流，在中央水道盘旋上升，组成一头比堤坝还高的纸鲸。',
      '纸鲸跃起时没有叫声，只有千万人同时提笔的沙沙声。它腹下脱落的名字贴着风散开，落在门板、伞面、船帆与公文上。一个老裁缝因此记起妹妹，两个争吵多年的邻居发现他们曾是同一场海难的幸存者。',
      '并非所有人都欢迎这份礼物。有人关门，有人把名字投入火里，也有人站在街心一遍遍念，直到声音嘶哑。沈砚原想用测绘图引导名字归位，看见这些反应后收起了笔。地图可以指出地址，不能规定谁必须回家。',
      '秦渺带卫队守住公所门口，却命令他们收起封条。她当众念出档案目录的第一页，并把自己的旧职与签字一起念出来。人群向她扔来一只墨瓶，她没有躲；墨迹落在铜印上，恰好遮住鲸鱼的嘴。',
      '陆葵把船坞七座浮台全部放开，让不愿待在家里的人有地方坐。莫铃在浮台之间架信箱，每只箱子都标明“可以撤回”。纸鲸在黄昏散成纸片，名字却没有再消失。',
      '公所终于发出谈判邀请，条件是暂不公开熄灯公约。沈砚把邀请翻过来，在上面写下答复：先让公约见光，再谈灯该由谁保管。',
    ],
  },
  {
    key: 'eight', title: '第八章·把灯交给谁', volume: 'names', stage: 'draft',
    outline: '公开听证与表决；秦渺承担个人责任，旧势力准备逆潮。', goal: '把价值冲突转成可执行的新制度难题。', beats: '公约公开→幸存者对质→顾潮生作证→表决规则争议→逆潮预警。', pov: '秦渺，结尾切沈砚。', foreshadow: '逆潮让所有被删版本短暂同时成立。',
    mentions: [{ entityType: 'event', key: 'covenant' }, { entityType: 'character', key: 'qin' }, { entityType: 'world', key: 'harbor' }],
    paragraphs: [
      '听证那天，公所大厅拆掉了主席台。四十支登记笔围成一圈，任何发言者都可以取一支，但每写一句，也必须留下自己的名字。秦渺把蓝鲸铜印放在空桌中央，宣布船籍司先接受审查，再主持审查。',
      '顾潮生讲完第一次熄灯，没有请求原谅。他只把历年灯务命令逐页摊开，让签名与后果一一对应。有人问他当年为何服从，他说因为那时把“少一些人痛苦”误当成“可以让另一些人不存在”。',
      '表决很快陷入争执：失忆者怎样投票，孩子由谁代理，不愿恢复记忆的人是否也要承担公共份额。沈砚看见秦渺数次想替大家给出整齐答案，又数次把话咽回去。规则正在变得缓慢，却第一次属于被它管理的人。',
      '他们最终定下三条临时约定：任何记忆不得由他人代交；任何共享都可撤回；任何救援不得要求先交出姓名。小满也在新船籍旁按了手印，手印不代表服从，只证明这一次决定里有他。',
      '深夜，雨潮历无风翻页，停在十月末。莫铃从邮局赶来，说逆潮提前了。那一夜所有被删掉的版本会短暂同时成立，旧船籍司准备借机恢复唯一底稿，把全城重新锁回一个版本。',
      '秦渺捡起铜印，印面已经裂开。她没有换新的，只用纸绳把两半绑在一起。“明日若还能盖章，”她说，“就让它先记住今天裂过。”',
    ],
  },
  {
    key: 'finale', title: '终章·纸上黎明', volume: 'names', stage: 'blueprint',
    outline: '逆潮中全员选择记忆份额；灯塔改造，向好线汇回主线。', goal: '兑现主题：共同体不是共享同一个版本，而是允许彼此保留差异。', beats: '海水倒退→旧港重叠→顾潮生登塔→莫铃拆信→全民书写→新船籍。', pov: '沈砚收束，关键动作分给五位主角。', foreshadow: '序章空白页成为新船籍首页；白鸦回信完成闭环。',
    mentions: [{ entityType: 'event', key: 'reverse' }, { entityType: 'event', key: 'dawn' }, { entityType: 'character', key: 'shen' }, { entityType: 'world', key: 'lighthouse' }, { entityType: 'country', key: 'country' }],
    paragraphs: [
      '逆潮开始时，海水沿着昨日的航线退回天外。沉没的船从空中落下，旧街道与新城叠在一起，被删去的人站在自家门口，像从未离开。纸上港不再是一张图，而是一叠彼此透光、又彼此争吵的纸。',
      '旧船籍司启动唯一底稿，所有纸面开始朝同一行字收缩。顾潮生提着旧灯钥登塔，每一步都碰见一个年轻的自己。他没有杀掉那些影子，只把每一道命令的代价重新说给他们听，直到塔顶只剩一个愿意回头的人。',
      '莫铃拆开那封写给自己的信。里面没有更好的航线，只有一句：别把另一种人生当成答案。她把信折成白鸦放飞，所有跨线邮路随之打开；平行港没有接管这里，只寄来一盏由许多人共同守过的灯。',
      '陆葵把七座浮台连成临时书写台，秦渺带卫队拆掉封港索。沈砚展开序章留下的空白船籍，请每个人写下愿意保存与愿意借出的记忆。有人只写名字，有人写一扇窗，也有人仍然留下空白。空白这一次不再等于被抹除。',
      '灯塔没有重新发出统一强光。无数窗格各自亮起，纸鲸从光里游过，把不愿公开的信封好，把愿意分享的故事送往下一座港。向好线在此汇回主线，不是因为它成为唯一正确，而是两种未来终于允许互相修改。',
      '黎明后，小满在新船籍首页写下自己的名字。笔划歪斜，墨水被海风吹开一点，却没有消失。沈砚在岸边画下最后一条线，又主动擦去港口外的一段，让图纸保留继续生长的余地。莫铃问这封信该寄往哪里，他说，寄给下一个愿意拆开它的人。',
    ],
  },
]

export const DEMO_INSPIRATIONS = [
  { title: '改写练习：如果秦渺没有公开公约', paragraphs: ['保留现有事件卡，把「熄灯公约」移到崩坏线，再观察第八章与终章的张力变化。', '注意：她仍可以作出一次小规模救助，人物弧光不会因为选择不同就失效。'] },
  { title: '下一篇：无人认领的天气', paragraphs: ['从白鸦邮局一格没有门牌的信柜开始。信里装着另一座港明天的雨。', '可复用莫铃、雨潮历与平行线，不必沿用沈砚的主线结局。'] },
] as const

export const DEMO_WORLDLINE_IDS = {
  main: 'main', good: 'paper-good', bad: 'paper-bad', parallel: 'paper-parallel', reverse: 'paper-reverse',
} as const

function indexIds<K extends string>(keys: readonly K[], start = 1): Record<K, number> {
  return Object.fromEntries(keys.map((key, index) => [key, start + index])) as Record<K, number>
}

/** 纯清单 / 离线自检使用；真实安装始终采用服务返回的自增 id。 */
export function createDemoReferenceIds(): DemoEntityIds {
  return {
    characters: indexIds(DEMO_CHARACTER_KEYS),
    events: indexIds(DEMO_EVENT_KEYS),
    tags: indexIds(DEMO_TAG_KEYS),
    entries: indexIds(DEMO_ENTRY_KEYS),
    volumes: indexIds(DEMO_VOLUME_KEYS, 101),
    chapters: indexIds(DEMO_CHAPTER_KEYS, 201),
    country: 1,
    novel: 100,
  }
}

export function demoEntityId(ids: DemoEntityIds, ref: DemoMentionSpec): number {
  if (ref.entityType === 'character') return ids.characters[ref.key as DemoCharacterKey]
  if (ref.entityType === 'event') return ids.events[ref.key as DemoEventKey]
  if (ref.entityType === 'world') return ids.entries[ref.key as DemoEntryKey]
  return ids.country
}

export function demoEntityLabel(ids: DemoEntityIds, ref: DemoMentionSpec): string {
  void ids
  if (ref.entityType === 'character') return DEMO_CHARACTERS.find((item) => item.key === ref.key)?.name ?? ref.key
  if (ref.entityType === 'event') return DEMO_EVENTS.find((item) => item.key === ref.key)?.title ?? ref.key
  if (ref.entityType === 'world') return DEMO_ENTRIES.find((item) => item.key === ref.key)?.title ?? ref.key
  return '澜屿联邦'
}

function image(artwork: DemoArtwork, key: string): string {
  const value = artwork[key]
  if (value === undefined || value === '') throw new Error(`示例图片缺失：${key}`)
  return value
}

function entityNode(
  id: string,
  ref: CanvasEntityRef,
  label: string,
  subtitle: string,
  imageUrl: string,
  position: { x: number; y: number },
  tags: string[],
): CanvasBoardNode {
  const kind = ref.entityType
  return {
    kind: 'entity', id, ref, position,
    snapshot: {
      label, subtitle, imageUrl,
      imageKind: kind === 'character' ? 'avatar' : kind === 'country' ? 'flag' : kind === 'event' ? 'header' : 'cover',
      fields: kind === 'event' ? { time: subtitle } : kind === 'world' ? { category: subtitle } : {},
      tags,
    },
    layout: defaultLayoutFor(kind),
  }
}

function edge(id: string, source: string, target: string, kind: CanvasBoardEdge['data']['kind'], label: string): CanvasBoardEdge {
  return { id, source, target, data: { kind, label } }
}

function timeEdge(
  id: string, source: string, target: string, date: string, endDate?: string,
): CanvasBoardEdge {
  return {
    id, source, target, targetHandle: 't10',
    data: { kind: 'timeline', label: endDate ? `${date} → ${endDate}` : date, date, ...(endDate ? { endDate } : {}) },
  }
}

export function createDemoBoards(
  ids: DemoEntityIds,
  artwork: DemoArtwork,
  workspaceKey: string,
  now = Date.now(),
): { main: CanvasBoard; secondary: CanvasBoard } {
  const main = createEmptyBoard(DEMO_MAIN_BOARD_NAME, workspaceKey)
  main.id = `paper-harbor-main:${workspaceKey}`
  main.createdAt = now
  main.updatedAt = now
  main.viewport = { x: -40, y: -20, zoom: 0.55 }

  const nodes: CanvasBoardNode[] = []
  DEMO_CHARACTERS.forEach((item, index) => nodes.push(entityNode(
    `paper-character-${item.key}`,
    { entityType: 'character', entityId: ids.characters[item.key] },
    item.name, item.occupation, image(artwork, item.avatarArt),
    { x: 60, y: 80 + index * 230 }, item.tags.map((key) => DEMO_TAGS.find((tag) => tag.key === key)?.name ?? key),
  )))
  DEMO_EVENTS.forEach((item, index) => nodes.push(entityNode(
    `paper-event-${item.key}`,
    { entityType: 'event', entityId: ids.events[item.key] },
    item.title, item.time, image(artwork, item.headerArt),
    { x: 400 + (index % 2) * 280, y: 80 + Math.floor(index / 2) * 210 },
    item.tags.map((key) => DEMO_TAGS.find((tag) => tag.key === key)?.name ?? key),
  )))
  DEMO_ENTRIES.forEach((item, index) => nodes.push(entityNode(
    `paper-world-${item.key}`,
    { entityType: 'world', entityId: ids.entries[item.key] },
    item.title, item.category, image(artwork, item.coverArt),
    { x: 1040, y: 80 + index * 200 }, item.tags.map((key) => DEMO_TAGS.find((tag) => tag.key === key)?.name ?? key),
  )))
  nodes.push(entityNode(
    'paper-country-lan', { entityType: 'country', entityId: ids.country }, '澜屿联邦', '群岛国家',
    image(artwork, 'country-flag'), { x: 60, y: 1280 }, ['港口群像'],
  ))
  DEMO_CHAPTERS.forEach((item, index) => nodes.push({
    kind: 'chapter', id: `paper-chapter-${item.key}`, entryId: ids.chapters[item.key], title: item.title,
    position: { x: 1400, y: 80 + index * 145 },
    workflow: { stage: item.stage, blueprint: { goal: item.goal, beats: item.beats, pov: item.pov, foreshadow: item.foreshadow }, notes: { [item.stage]: item.outline } },
  }))
  nodes.push(
    { kind: 'note', id: 'paper-note-theme', position: { x: 1040, y: 1320 }, text: '主题：共同体不是共用同一版记忆，而是允许彼此修改。' },
    { kind: 'note', id: 'paper-note-branch', position: { x: 1040, y: 1430 }, text: '改写入口：第四章命名选择、第八章公约表决、终章谁留下空白。' },
    { kind: 'note', id: 'paper-note-pace', position: { x: 1040, y: 1540 }, text: '张力在逆潮之夜到 100；黎明降至 36，但保留制度难题。' },
    { kind: 'view', id: 'paper-view-table', position: { x: 1750, y: 80 }, view: 'table' },
    { kind: 'view', id: 'paper-view-album', position: { x: 1750, y: 220 }, view: 'album' },
    { kind: 'view', id: 'paper-view-timeline', position: { x: 1750, y: 360 }, view: 'timeline' },
    { kind: 'view', id: 'paper-view-relations', position: { x: 1750, y: 500 }, view: 'relations' },
    { kind: 'timeline', id: 'paper-timeline-main', position: { x: 400, y: 1380 }, startYear: 1294, endYear: 1294, startDate: '1294-03-01', endDate: '1294-11-15', scale: 'auto', snapDays: 1, labelEvery: 1, accent: 'var(--oc-accent-1)', allowMultiple: true, size: { w: 900, h: 170 } },
    { kind: 'timeline', id: 'paper-timeline-spring', position: { x: 400, y: 1580 }, startYear: 1294, endYear: 1294, startDate: '1294-03-01', endDate: '1294-05-31', scale: 'day', snapDays: 1, labelEvery: 7, accent: 'var(--oc-accent-3)', allowMultiple: true, size: { w: 900, h: 150 } },
    { kind: 'timeline', id: 'paper-timeline-branches', position: { x: 400, y: 1760 }, startYear: 1294, endYear: 1294, startDate: '1294-06-01', endDate: '1294-09-30', scale: 'month', snapDays: 1, labelEvery: 1, accent: 'var(--oc-accent-5)', allowMultiple: true, size: { w: 900, h: 150 } },
    { kind: 'timeline', id: 'paper-timeline-reverse', position: { x: 400, y: 1940 }, startYear: 1294, endYear: 1294, startDate: '1294-10-01', endDate: '1294-11-15', scale: 'day', snapDays: 1, labelEvery: 2, accent: 'var(--oc-accent-2)', allowMultiple: true, size: { w: 900, h: 150 } },
  )
  main.nodes = nodes

  const edges: CanvasBoardEdge[] = [
    edge('paper-cause-letter', 'paper-character-shen', 'paper-event-letter', 'cause', '收信并行动'),
    edge('paper-cause-registry', 'paper-event-letter', 'paper-event-registry', 'cause', '引出'),
    edge('paper-cause-blackout', 'paper-event-registry', 'paper-event-blackout', 'cause', '触发'),
    edge('paper-foreshadow-letter', 'paper-note-theme', 'paper-event-letter', 'foreshadow', '序章埋设'),
    edge('paper-foreshadow-paper', 'paper-world-paper', 'paper-event-dawn', 'foreshadow', '终章回收'),
    edge('paper-parallel-reunion', 'paper-event-reunion', 'paper-event-passenger', 'parallel', '另一种命名制度'),
    edge('paper-parallel-chapter', 'paper-chapter-one', 'paper-chapter-six', 'parallel', '规则对照'),
    edge('paper-contrast-shen-qin', 'paper-character-shen', 'paper-character-qin', 'contrast', '直觉 / 程序'),
    edge('paper-contrast-lines', 'paper-event-whale', 'paper-event-covenant', 'contrast', '街头行动 / 公共听证'),
    edge('paper-reference-chapter', 'paper-chapter-prologue', 'paper-event-letter', 'reference', '正文对应'),
    edge('paper-reference-entry', 'paper-chapter-two', 'paper-world-lighthouse', 'reference', '场景设定'),
    edge('paper-custom-mentor', 'paper-character-gu', 'paper-character-shen', 'custom', '不替他画完'),
    edge('paper-custom-post', 'paper-character-mo', 'paper-world-post', 'custom', '只寄一封'),
  ]
  DEMO_EVENTS.forEach((item) => {
    edges.push(timeEdge(`paper-time-main-${item.key}`, `paper-event-${item.key}`, 'paper-timeline-main', item.time, item.endTime))
  })
  edges.push(
    timeEdge('paper-time-spring-letter', 'paper-event-letter', 'paper-timeline-spring', '1294-03-12'),
    timeEdge('paper-time-spring-registry', 'paper-event-registry', 'paper-timeline-spring', '1294-03-13', '1294-03-14'),
    timeEdge('paper-time-spring-blackout', 'paper-event-blackout', 'paper-timeline-spring', '1294-04-02'),
    timeEdge('paper-time-branch-passenger', 'paper-event-passenger', 'paper-timeline-branches', '1294-06-05'),
    timeEdge('paper-time-branch-reunion', 'paper-event-reunion', 'paper-timeline-branches', '1294-07-09'),
    timeEdge('paper-time-reverse-main', 'paper-event-reverse', 'paper-timeline-reverse', '1294-10-27', '1294-10-28'),
    timeEdge('paper-time-reverse-dawn', 'paper-event-dawn', 'paper-timeline-reverse', '1294-11-01'),
    timeEdge('paper-time-chapter-prologue', 'paper-chapter-prologue', 'paper-timeline-main', '1294-03-12'),
    timeEdge('paper-time-chapter-prologue-spring', 'paper-chapter-prologue', 'paper-timeline-spring', '1294-03-12'),
    timeEdge('paper-time-chapter-finale', 'paper-chapter-finale', 'paper-timeline-reverse', '1294-11-01'),
  )
  main.edges = edges

  const secondary = createEmptyBoard(DEMO_SECOND_BOARD_NAME, workspaceKey)
  secondary.id = `paper-harbor-secondary:${workspaceKey}`
  secondary.createdAt = now
  secondary.updatedAt = now
  secondary.viewport = { x: 0, y: 0, zoom: 0.75 }
  secondary.nodes = [
    { kind: 'note', id: 'paper-secondary-note', position: { x: 60, y: 60 }, text: '改写规则：先复制关系与事件，再改世界线归属；保留原主线便于对照。' },
    entityNode('paper-secondary-qin', { entityType: 'character', entityId: ids.characters.qin }, '秦渺', '船籍审查官', image(artwork, 'portrait-qin'), { x: 60, y: 220 }, ['人物弧光']),
    entityNode('paper-secondary-covenant', { entityType: 'event', entityId: ids.events.covenant }, '熄灯公约', '1294-09-03', image(artwork, 'event-storm'), { x: 400, y: 60 }, ['关键转折']),
    entityNode('paper-secondary-reverse', { entityType: 'event', entityId: ids.events.reverse }, '逆潮之夜', '1294-10-27', image(artwork, 'event-storm'), { x: 400, y: 260 }, ['潮汐谜团']),
    { kind: 'chapter', id: 'paper-secondary-chapter', entryId: ids.chapters.eight, title: DEMO_CHAPTERS.find((item) => item.key === 'eight')?.title ?? '第八章', position: { x: 740, y: 60 }, workflow: { stage: 'blueprint', blueprint: { goal: '试写公约没有公开的分支。', beats: '秘密转移→分裂→再选择。', pov: '秦渺', foreshadow: '裂开的铜印' }, notes: { blueprint: '仅修改分支，不覆盖主线正文。' } } },
    { kind: 'timeline', id: 'paper-secondary-timeline', position: { x: 400, y: 500 }, startYear: 1294, endYear: 1294, startDate: '1294-09-01', endDate: '1294-11-02', scale: 'day', snapDays: 1, allowMultiple: true, size: { w: 700, h: 140 } },
  ]
  secondary.edges = [
    edge('paper-secondary-cause', 'paper-secondary-covenant', 'paper-secondary-reverse', 'cause', '未公开则冲突提前'),
    edge('paper-secondary-reference', 'paper-secondary-chapter', 'paper-secondary-covenant', 'reference', '改写依据'),
    timeEdge('paper-secondary-time', 'paper-secondary-reverse', 'paper-secondary-timeline', '1294-10-27', '1294-10-28'),
  ]
  return { main, secondary }
}

export function createDemoWritingProgress(novelId: number, now = new Date()): WritingProgressData {
  const key = `novel:${novelId}`
  const today = localDateKey(now)
  let progress = setBookGoal({ version: 1, books: {} }, key, DEMO_NOVEL_TITLE, {
    dailyTarget: 800,
    totalTarget: 36_000,
    deadline: shiftDateKey(today, 30),
  }, now).data
  const totalWords = DEMO_CHAPTERS.reduce((sum, chapter) => sum + chapter.paragraphs.join('').replace(/\s/g, '').length, 0)
  const milestones = [0.32, 0.65, 1]
  let previousWords = 0
  milestones.forEach((ratio, index) => {
    const date = shiftDateKey(today, index - 2)
    const observedAt = new Date(`${date}T12:00:00`)
    const currentWords = index === milestones.length - 1 ? totalWords : Math.round(totalWords * ratio)
    progress = observeWriting(progress, key, DEMO_NOVEL_TITLE, previousWords, observedAt).data
    progress = observeWriting(progress, key, DEMO_NOVEL_TITLE, currentWords, observedAt).data
    previousWords = currentWords
  })
  return progress
}

export const LEGACY_DEMO_CHARACTERS: Readonly<Record<string, string>> = {
  林知遥: '能听见星光落地的声音。',
  阿岩: '从矿脉里醒来的岩灵',
  岚: '追着星声走到这座城的人',
  灰羽: '只在雨夜开门，卖消息也卖沉默。',
}

export const LEGACY_DEMO_EVENTS = ['初遇', '星声觉醒', '追猎', '抉择', '失约', '回声', '星火', '星声不灭', '回声吞城', '尾声'] as const
export const LEGACY_DEMO_ENTRIES = ['示例小说·星声', '第一章·星声', '第二章·旧钟楼', '第三章·追猎', '第四章·抉择', '第五章·失约', '第六章·回声', '使用说明·全功能导览'] as const
export const LEGACY_DEMO_TAGS = ['主角', '星语者', '关键事件'] as const
export const LEGACY_DEMO_WORLDLINES = ['wl-demo-good', 'wl-demo-bad'] as const
