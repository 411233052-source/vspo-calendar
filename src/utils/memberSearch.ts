import { members, type VspoMember } from './dateUtils'

/**
 * 搜尋用讀音／別名（僅影響搜尋，不影響顯示與正式資料）。
 * 內容為姓名假名讀音、羅馬字變體與異體字；要加暱稱時直接補在這裡即可。
 */
const MEMBER_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  sumire: ['かがすみれ'],
  nazuna: ['かがなずな'],
  uruha: ['いちのせうるは'],
  toto: ['こがらとと'],
  noa: ['くるみのあ', 'noa kurumi', 'kurumi noa'],
  hinano: ['たちばなひなの'],
  ren: ['きさらぎれん'],
  mimi: ['とさきみみ', '兎咲ミミ'],
  sena: ['あすみせな'],
  lisa: ['はなぶさりさ', 'risa hanabusa', 'hanabusa risa'],
  qpi: ['かみなりきゅぴ', 'kyupi'],
  beni: ['やくもべに'],
  ema: ['あいざわえま'],
  runa: ['しのみやるな', 'luna'],
  tsuna: ['ねこたつな'],
  ramune: ['しらなみらむね', 'lamune'],
  met: ['こもりめと', 'meto komori', 'komori meto'],
  akari: ['ゆめのあかり'],
  kuromu: ['やのくろむ'],
  kokage: ['つむぎこかげ'],
  yuuhi: ['せんどうゆうひ', 'yuhi sendo', 'sendo yuhi', 'sendou yuuhi'],
  hanabi: ['ちょうやはなび', 'chouya hanabi'],
  moka: ['あまゆいもか'],
  saine: ['ぎんじょうさいね', 'ginjou saine'],
  chise: ['たつまきちせ'],
  remia: ['あおつきれみあ'],
  arya: ['くろはありあ', 'aria'],
  jira: ['じさきじら'],
  narin: ['みくれなりん'],
  riko: ['そらりりこ'],
  eris: ['すずかみえりす'],
  juno: ['うめぞのじゅの'],
}

/** 全形／半形、大小寫、片假名／平假名與空白差異一律視為相同 */
export function normalizeSearchText(value: string): string {
  return value
    // 獨立濁點／半濁點先轉為結合字元，NFKC 才會合成（か゛ → が）
    .replace(/\u309b/g, '\u3099')
    .replace(/\u309c/g, '\u309a')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s・･.'’-]/g, '')
}

export function memberSearchTerms(member: VspoMember): string[] {
  // 英文名同時支援「姓 名」與「名 姓」
  const reversedEn = member.name_en.split(/\s+/).reverse().join(' ')
  return [
    member.name_jp,
    member.name_en,
    reversedEn,
    member.name_zh ?? '',
    member.id,
    ...(MEMBER_SEARCH_ALIASES[member.id] ?? []),
  ].filter(Boolean)
}

const SEARCH_INDEX = members.map((member) => ({
  member,
  terms: memberSearchTerms(member).map(normalizeSearchText),
}))

/** 開頭相符優先，其次為部分相符；空字串回傳全部成員 */
export function searchMembers(query: string): VspoMember[] {
  const q = normalizeSearchText(query)
  if (!q) return SEARCH_INDEX.map(({ member }) => member)
  const prefix: VspoMember[] = []
  const partial: VspoMember[] = []
  for (const { member, terms } of SEARCH_INDEX) {
    if (terms.some((term) => term.startsWith(q))) prefix.push(member)
    else if (terms.some((term) => term.includes(q))) partial.push(member)
  }
  return [...prefix, ...partial]
}
