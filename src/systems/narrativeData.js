// ============================================================================
//  src/systems/narrativeData.js — 《一样的月光 · 广寒》
//  Complete 4-Act First-Person Narrative, 14 World Echoes (17 Spatial Points),
//  Dual-Deity Branching Dialogues, and 3 Weighty Endings.
//  Pure data module (zero Three.js dependency).
// ============================================================================

export const OPENING = {
  // First-person awakening inside 晦城 lantern-lit wet Main Avenue
  feet: [2.5, 0, 292.0],
  eyeHeight: 1.68,
  yaw: 0.04,
  initialPitch: -0.14,  // -8 deg: first glance rests on wet obsidian puddle & lantern reflection
  settledPitch: 0.02,   // rises gently toward the hooded procession & distant cold moonbeam
  fov: 62,

  lines: [
    { at: 1.2,  dur: 2.6, text: '晦城的人，夜里不说再见。' },
    { at: 4.2,  dur: 3.1, text: '他们只说，把灯留着。' },
    { at: 7.8,  dur: 3.3, text: '我替许多人，收过灯。' },
    { at: 11.8, dur: 3.6, text: '只有我娘的那一盏，没有。' },
    { at: 16.0, dur: 3.8, text: '今夜，我听见她回来了。' },
  ],

  knockAt: 11.2,
  chapterAt: 20.4,
};

export const ACTS = [
  {
    id: 1,
    numeral: '壹',
    title: '檐下有人',
    place: '晦城',
    goal: '循着敲门声，穿过晦城主街，去城北的牌坊影界。',
    verse: '檐下三千灯，独有一盏未归。',
  },
  {
    id: 2,
    numeral: '贰',
    title: '一分人间',
    place: '登月阶',
    goal: '候月蚀登阶，或借三处平台残炉歇息，去看最上面的那个人。',
    verse: '人间一分，石上千年。',
  },
  {
    id: 3,
    numeral: '叁',
    title: '水中无我',
    place: '月台',
    goal: '走过寂静的月台，去月池南岸听一听水里的声音。',
    verse: '水能留月，不能留人。',
  },
  {
    id: 4,
    numeral: '肆',
    title: '一样的月光',
    place: '广寒宫',
    goal: '登上丹陛，问一问那个始终站在台沿的人。',
    verse: '今夜照我者，亦曾照故人。',
  },
];

export const NODES = [
  // ==========================================================
  // ACT I — 晦城 / 影界
  // ==========================================================
  {
    id: 'city_knock',
    act: 1,
    kind: 'warm',
    pos: [4.2, 0, 276.5],
    alternatePos: [
      [-2.2, 0, 266.0],
      [3.4, 0, 256.0],
    ],
    radius: 6.2,
    focusLift: 1.15,
    promptVerb: '听响',
    title: '两轻，一重',
    speaker: '补棚的老人',
    lines: [
      '别踩那道白圈。昨夜里，才又补过一回。',
      '你也听见敲门声了？',
      '我在这里补了四十年的棚。',
      '有一回，听见我娘喊我吃饭。',
      '那年，我已经比她死的时候老了。',
    ],
    afterthought: '是她。第三下，她总敲得重一些。',
    whisperAudioCue: 'knock_two_soft_one_low',
    unlocksFlag: 'heardKnock',
  },

  {
    id: 'shadow_stele',
    act: 1,
    kind: 'echo',
    pos: [-12.6, 0, 124.8],
    alternatePos: [
      [12.6, 0, 124.8],
    ],
    radius: 5.8,
    focusLift: 1.75,
    promptVerb: '抚碑',
    title: '逾影即石',
    speaker: '禁月碑',
    lines: [
      '逾影即石。',
      '碑阴另有一行小字，刻得极浅。',
      '「若见我妻，烦请告诉她。」',
      '「我那日出门，没有生她的气。」',
    ],
    afterthought: '字迹到这里断了。下面还有半个「妻」字。',
    whisperAudioCue: 'stone_nail_scrape',
    unlocksFlag: 'readStele',
  },

  {
    id: 'minute_clock',
    act: 1,
    kind: 'warm',
    pos: [-14.6, 0, 134.8],
    radius: 6.4,
    focusLift: 2.1,
    promptVerb: '候漏',
    title: '一分',
    speaker: '守漏人',
    lines: [
      '看着。这一漏尽了，恰好一分。',
      '一分，够一个人走多远？',
      '从我家灶台，走到我爹床前，再回来。',
      '他咽气的时候，我正走到灶台。',
      '后来，我就一直站在这里。',
    ],
    afterthought: '血月掩住清光时，漏仍在走，身上的寒却会停。按 E，可候月蚀。',
    whisperAudioCue: 'bronze_single_drop',
    unlocksFlag: 'knowsMinute',
    triggersEclipseHint: true,
  },

  // ==========================================================
  // ACT II — 登月阶
  // ==========================================================
  {
    id: 'lifted_child',
    act: 2,
    kind: 'echo',
    pos: [3.1, 4.8, 112.5],
    radius: 7.0,
    focusLift: 1.55,
    bindAnchor: 'motherAndChild',
    promptVerb: '仰望',
    title: '再高一些',
    speaker: '举着孩子的女人',
    lines: [
      '再高一些。',
      '你看见了么？',
      '那就是月亮。',
      '回去以后，画给娘看。',
    ],
    afterthought: '她的两只脚，都朝着山下。',
    whisperAudioCue: 'child_small_breath',
    unlocksFlag: 'sawChild',
  },

  {
    id: 'lion_first',
    act: 2,
    kind: 'sanctuary',
    sanctuaryId: 'landing_sanctuary_1',
    pos: [-24.4, 60, 27],
    radius: 7.2,
    focusLift: 2.0,
    bindAnchor: 'lionFirst',
    promptVerb: '拂尘',
    title: '第一百级',
    speaker: '石狮足下的刻字',
    lines: [
      '我到这里时，手还暖着。',
      '阿兄，往上走。',
      '你若回头，我还得笑给你看。',
    ],
    afterthought: '刻字的人，用的是一枚缺了口的铜钱。残炉微温，身上的寒意暂退。',
    whisperAudioCue: 'coin_against_granite',
    unlocksFlag: 'heardBrother',
  },

  {
    id: 'lion_second',
    act: 2,
    kind: 'sanctuary',
    sanctuaryId: 'landing_sanctuary_2',
    pos: [24.4, 120, -79],
    radius: 7.2,
    focusLift: 2.0,
    bindAnchor: 'lionSecond',
    promptVerb: '听风',
    title: '第二百级',
    speaker: '风里的男人',
    lines: [
      '阿弟，我没有回头。',
      '我一直走，一直走。',
      '后来，走到再也听不见你了。',
      '才知道，你那时是在哭。',
    ],
    afterthought: '石狮朝着山下。它替这个人，回了一次头。残炉微温，可在此喘息。',
    whisperAudioCue: 'wind_below_stair',
    unlocksFlag: 'heardElderBrother',
  },

  {
    id: 'lion_third',
    act: 2,
    kind: 'sanctuary',
    sanctuaryId: 'landing_sanctuary_3',
    pos: [-24.4, 180, -185],
    radius: 7.2,
    focusLift: 2.0,
    bindAnchor: 'lionThird',
    promptVerb: '辨认',
    title: '第三百级',
    speaker: '挑灯人',
    lines: [
      '石缝里，卡着一截褪色的灯绳。',
      '两股并着，绕三回，再从左边穿出来。',
      '这样的结，雨里也不会松。',
      '我娘教过我。',
    ],
    afterthought: '那年她说，学会了，往后就不用等她回来系了。前方，便是最后的百级。',
    whisperAudioCue: 'hemp_knot_tighten',
    unlocksFlag: 'knowsKnot',
  },

  {
    id: 'last_hand',
    act: 2,
    kind: 'deity',
    pos: [-2.1, 239.5, -299.5],
    radius: 5.5,
    focusLift: 0.72,
    bindAnchor: 'lastOneHand',
    promptVerb: '握住',
    title: '半寸',
    speaker: '挑灯人',
    lines: [
      '左手。',
      '小指蜷在掌心里。',
      '那是竹篾割断了筋，后来，便再伸不直了。',
      '……',
      '娘。',
      '你怎么，连灯也没有带回来。',
    ],
    afterthought: '她的右手垂在石阶上。指节磨得很白。',
    whisperAudioCue: 'knock_two_soft_one_low',
    unlocksFlag: 'foundMother',
    performance: {
      silenceBefore: 0.9,
      fov: 50,
      duration: 1.8,
      protectedReading: true,
    },
  },

  // ==========================================================
  // ACT III — 月台
  // ==========================================================
  {
    id: 'pool_memory',
    act: 3,
    kind: 'echo',
    pos: [0, 240, -352],
    radius: 7.0,
    focusLift: 0.6,
    promptVerb: '照影',
    title: '水里的人',
    speaker: '水中人声',
    lines: [
      '你把灯拿近些。',
      '我瞧不清你的脸。',
      '……',
      '你把灯拿近些。',
      '我瞧不清你的脸。',
    ],
    afterthought: '我已经把灯拿近了。她还是说着同一句话。',
    whisperAudioCue: 'echo',
    unlocksFlag: 'knowsRepetition',
  },

  {
    id: 'laurel_axe',
    act: 3,
    kind: 'echo',
    pos: [78, 240, -465],
    radius: 8.5,
    focusLift: 1.6,
    promptVerb: '试斧',
    title: '斧下新年',
    speaker: '吴刚留下的字',
    lines: [
      '初来时，我每日砍一斧。',
      '树一夜便长好。我以为，自己还有许多个明日。',
      '后来有一年，我没有砍。',
      '树上的伤口，也没有再长。',
      '原来，一直不肯停手的，是我。',
    ],
    afterthought: '斧柄被手掌磨亮的地方，恰好容得下一只手。',
    whisperAudioCue: 'axe_wood_resonance',
    worldEffect: 'petalGust',
    unlocksFlag: 'knowsAxe',
  },

  {
    id: 'rabbit_mortar',
    act: 3,
    kind: 'echo',
    pos: [-68, 240, -445],
    radius: 8.0,
    focusLift: 1.4,
    promptVerb: '拾药',
    title: '不死药',
    speaker: '药臼底铭',
    lines: [
      '桂花一钱。',
      '新雪三两。',
      '亡人未尽之言，少许。',
      '服之，故人声容如昨。',
      '不得与故人言。',
    ],
    afterthought: '最后一句，被人用指甲刮过许多次。',
    whisperAudioCue: 'jade_pestle_empty',
    unlocksFlag: 'knowsMedicine',
  },

  {
    id: 'incense_names',
    act: 3,
    kind: 'echo',
    pos: [0, 240, -530],
    radius: 8.0,
    focusLift: 2.2,
    promptVerb: '听名',
    title: '无人应答',
    speaker: '博山炉中的声音',
    lines: [
      '有人喊爹。',
      '有人喊着一匹马的名字。',
      '有个女人，一遍遍问她的孩子冷不冷。',
      '我在这里站了很久。',
      '没有听见一句，应答。',
    ],
    afterthought: '烟直直地上去。这里连风也没有。',
    whisperAudioCue: 'stele',
    unlocksFlag: 'knowsSilence',
  },

  // ==========================================================
  // ACT IV — 广寒宫
  // ==========================================================
  {
    id: 'goddess_edge',
    act: 4,
    kind: 'deity',
    pos: [0, 256, -640],
    radius: 9.5,
    focusLift: 2.25,
    bindAnchor: 'goddessFace',
    promptVerb: '问月',
    title: '望阶之人',
    speaker: '月之女神',
    lines: [
      '走到这里的人，大多先问我一件事。',
      '他们想知道，自己的家人，是否也曾走到这里。',
      '你不必问了。',
      '我记得她。',
    ],
    whisperAudioCue: 'goddess',
    unlocksFlag: 'metGoddess',
    dialogue: 'goddess',
  },

  {
    id: 'jade_disc',
    act: 4,
    kind: 'deity',
    pos: [0, 258, -700],
    radius: 14.0,
    focusLift: 2.6,
    bindAnchor: 'jadeDisc',
    promptVerb: '问璧',
    title: '一样的月光',
    speaker: '月神',
    lines: [
      '你一路带来的灯，快要灭了。',
      '坐一会儿吧。',
      '许多年了，没有活人陪我等过一盏灯灭。',
    ],
    whisperAudioCue: 'moongod',
    unlocksFlag: 'metMoonGod',
    dialogue: 'moonGod',
  },
];

export const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

export const DIALOGUES = {
  goddess: {
    start: 'recognition',
    completeFlag: 'goddessComplete',
    cameraFocus: {
      // Intimate 3/4 side-over-shoulder framing preserving her gaze down the stair
      camOffset: [-2.85, 2.35, -3.4],
      lookAt: [0.0, 258.55, -640.0],
      fov: 46,
    },
    stages: {
      recognition: {
        speaker: '月之女神',
        lines: [
          '她来到这里的那一年，桂花开得很迟。',
          '她穿了一双不合脚的鞋。',
          '走到第二百级，鞋后跟已经磨穿了。',
        ],
        choices: [
          {
            id: 'remember',
            text: '你为什么记得她？',
            response: [
              '因为那天，有七十三个人走上石阶。',
              '我记得七十三张脸。',
              '到今日，城里还有人记得其中的十一张。',
            ],
            flag: 'askedMemory',
            next: 'edge',
          },
          {
            id: 'anger',
            text: '你看着她死了。',
            response: [
              '是。',
              '我看着她的手，一点一点失去颜色。',
              '你可以恨我。',
              '只是不要以为，我那时没有看她。',
            ],
            flag: 'accusedGoddess',
            next: 'edge',
          },
          {
            id: 'fear',
            text: '她那时，很疼么？',
            response: [
              '开始有一点。',
              '后来，她一直在想一件事。',
              '她想，临走以前，炉子上的火灭了没有。',
            ],
            flag: 'askedPain',
            next: 'edge',
          },
        ],
      },

      edge: {
        speaker: '月之女神',
        lines: [
          '我初来时，也站在那一级石阶上。',
          '那时，站在这里的人，已经很老了。',
          '她向我伸了一次手。',
          '我便替她站到了今日。',
        ],
        choices: [
          {
            id: 'reach',
            text: '那你为什么不拉她一把？',
            response: [
              '我伸过手。',
              '她也握住了。',
              '可她的手，仍旧在我手心里变成了石头。',
              '这座宫殿能留下一个人的样子。',
              '留不住她。',
            ],
            flag: 'askedRescue',
            next: 'lastWord',
          },
          {
            id: 'leave',
            text: '你可以不看。',
            response: [
              '有一年，我进殿去避雪。',
              '雪停时，石阶上多了一个人。',
              '我至今不知道，那个人是哭着，还是笑着来的。',
              '此后，我没有再进去过。',
            ],
            flag: 'askedWitness',
            next: 'lastWord',
          },
        ],
      },

      lastWord: {
        speaker: '月之女神',
        lines: [
          '你娘最后，听见了你爹的声音。',
          '他说，别上来。',
          '他说，孩子还小。',
          '她听完，便回过头，去看晦城。',
        ],
        choices: [
          {
            id: 'called',
            text: '她后来，一直在叫我。',
            response: [
              '她没有叫你。',
              '她只是想回家。',
              '那三声，是她在敲门。',
              '她大约以为，自己已经走到了家门口。',
            ],
            flag: 'knowsKnockTruth',
            next: null,
          },
          {
            id: 'waited',
            text: '我等了她十七年。',
            response: [
              '我知道。',
              '可是她不知道。',
              '她留在月光里的那一分钟，才过去了半寸。',
              '你已经长得这样高了。',
            ],
            flag: 'knowsLostYears',
            next: null,
          },
          {
            id: 'say',
            text: '我能不能，告诉她我过得很好？',
            response: [
              '你可以说。',
              '只是说的时候，要知道，她听不见。',
              '……',
              '我听得见。',
            ],
            flag: 'spokeToLiving',
            next: null,
          },
        ],
      },
    },
    exitLines: [
      '正殿的门开着。殿里有一面青玉璧。',
      '今夜，守璧的人，终于等到了一个可以接过它的人。',
      '你若进去，替我问他一句。',
      '他还记不记得，自己的名字。',
    ],
  },

  moonGod: {
    start: 'truth',
    cameraFocus: {
      camPos: [0.0, 258.4, -686.5],
      lookAt: [0.0, 261.2, -700.0],
      fov: 46,
    },
    stages: {
      truth: {
        speaker: '月神',
        lines: [
          '很久以前，我也有一个女儿。',
          '她病得很重。我守在床边，怕睡着了，听漏她最后一句话。',
          '于是我造了这面璧。',
          '它果然替我留下了她的声音。',
          '她说，爹，我想睡了。',
          '此后千年，她一直没有睡着。',
        ],
        choices: [
          {
            id: 'why',
            text: '后来，为什么成了所有人？',
            response: [
              '我以为，旁人也会愿意留下那一分钟。',
              '我把璧举到了天上。',
              '月光照过一户人家的窗，也照过另一户。',
              '我没有问过他们。',
            ],
            next: 'cost',
          },
          {
            id: 'name',
            text: '外面的人问，你还记不记得自己的名字。',
            response: [
              '……',
              '我记得女儿唤我爹。',
              '再早一些的事，已经记不清了。',
              '劳她惦记。',
            ],
            flag: 'returnedQuestion',
            next: 'cost',
          },
          {
            id: 'eclipse',
            text: '月蚀的时候，她们去了哪里？',
            response: [
              '没有去哪里。',
              '只是璧看不见人间了。',
              '它不再取走新的声音，也不再放出旧的。',
              '那是她们难得的安静。',
            ],
            next: 'cost',
          },
        ],
      },

      cost: {
        speaker: '月神',
        lines: [
          '璧里有你娘最后的一分钟。',
          '你可以留下它。此后，月光仍旧照着晦城。',
          '也可以敲碎它。从此不再有人化石，亡人的声音也一同散去。',
          '还有一条路。',
          '用一个活人的余生，替城里所有的人守住这面璧。',
          '将它转向殿内。只收旧声，不再照取新人。',
          '守璧的人，便不能再回去了。',
        ],
        choices: [
          { id: 'keep',  text: '把灯放下。让月亮仍旧照着。', next: 'confirmKeep' },
          { id: 'break', text: '拿起青玉璧。', next: 'confirmBreak' },
          { id: 'stay',  text: '接过他的手。让我来守。', next: 'confirmStay' },
        ],
      },

      confirmKeep: {
        speaker: '月神',
        lines: [
          '明夜，仍会有人听见所爱之人的声音。',
          '也仍会有人走上那条石阶。',
          '你愿意么？',
        ],
        choices: [
          { text: '今夜，我还舍不得。', ending: 'keep' },
          { text: '让我再想一想。', next: 'cost' },
        ],
      },

      confirmBreak: {
        speaker: '月神',
        lines: [
          '你把它举起来以前，再听一听吧。',
          '这是最后一次了。',
        ],
        choices: [
          { text: '娘。我要回家了。', ending: 'break' },
          { text: '把璧放回去。', next: 'cost' },
        ],
      },

      confirmStay: {
        speaker: '月神',
        lines: [
          '你会看着城里认识的人，一个一个老去。',
          '你可以听见他们。',
          '他们再也听不见你。',
        ],
        choices: [
          { text: '把灯送回去。人留下。', ending: 'stay' },
          { text: '我还想回家。', next: 'cost' },
        ],
      },
    },
  },
};

export const ENDINGS = {
  keep: {
    id: 'keep',
    numeral: '甲',
    title: '灯仍明',
    audioCue: 'ending_lantern',
    verdict: [
      '今夜，月色很好。',
      '有人听见故人归来。',
      '有人替他，把门开着。',
    ],
    footnote: '远处又有暖灯逆着人群向北而行。木门轻响：两轻，一重。',
  },
  break: {
    id: 'break',
    numeral: '乙',
    title: '此后无月',
    audioCue: 'ending_shatter',
    verdict: [
      '那一年，晦城的人开始拆去屋顶。',
      '我终于记不起她的声音了。',
      '却记得，她怕雨。',
    ],
    footnote: '石像仍是石像，只是从今往后，再也没有人会变成石头。',
  },
  stay: {
    id: 'stay',
    numeral: '丙',
    title: '守灯人',
    audioCue: 'ending_frost',
    verdict: [
      '后来，山下的孩子都可以看月亮。',
      '他们不知道我的名字。',
      '他们也不必知道。',
    ],
    footnote: '很久以后，正殿敞开的门扉上，轻轻响了三下。',
  },
};
