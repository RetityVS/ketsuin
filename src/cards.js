/* ============================================================
   Ketsuin — Hệ Thống Thẻ Kỹ Năng Thống Nhất (PvP & PvE)
   Không buff mana/Chú Lực — tập trung Thể Thuật × Nhẫn Thuật,
   Biến Chiêu, Khế Ước đánh đổi và Thể Chất nhẹ.
   ============================================================ */

export const MAX_BUILD_SLOTS = 5;
export const MAX_VOW_CARDS = 2;

export const CARD_CATS = {
  synergy: { label: 'THỂ × NHẪN', cls: 'cat-synergy' },
  morph:   { label: 'BIẾN CHIÊU', cls: 'cat-morph' },
  vow:     { label: 'KHẾ ƯỚC',    cls: 'cat-vow' },
  phys:    { label: 'THỂ CHẤT',   cls: 'cat-phys' },
};

export const CARDS = [
  /* ---------- 1. THỂ × NHẪN (6 thẻ) ---------- */
  {
    id: 'fire_detonate',
    cat: 'synergy',
    k: '爆',
    name: 'Dẫn Hỏa Quyền',
    formula: 'Hỏa Liên gắn Ấn → Đấm trúng kích nổ hất tung',
    desc: 'Trúng Hỏa Liên để lại Dấu Lửa 5s. Cú đấm kế tiếp kích nổ hất tung & mở Liên Hoàn.',
    signs: [0],
  },
  {
    id: 'parry_bolt',
    cat: 'synergy',
    k: '返',
    name: 'Phản Lôi Giáp',
    formula: 'Parry trúng → Tự phóng 2 tia Thiên Châm gây choáng',
    desc: 'Phản đòn (F) thành công lập tức giật 2 tia sét vào kẻ tấn công hoặc địch gần nhất.',
    signs: [1],
  },
  {
    id: 'slam_frost',
    cat: 'synergy',
    k: '墜',
    name: 'Không Kích Hàn Nha',
    formula: 'Đập đất Không chiến → Tỏa vòng 6 gai Băng',
    desc: 'Đòn Đập Giáng Không chiến bung vòng gai Hàn Nha bán kính 5.5m đóng băng địch xung quanh.',
    signs: [2],
  },
  {
    id: 'sub_bomb',
    cat: 'synergy',
    k: '替',
    name: 'Thế Thân Bộc Phá',
    formula: 'Thế Thân → Khúc gỗ nổ sau 0.45s hất văng',
    desc: 'Khúc gỗ Thế Thân (Shift) phát nổ xung kích sau 0.45s, đẩy lùi mạnh và làm choáng địch.',
    signs: null,
  },
  {
    id: 'bf_free_sign',
    cat: 'synergy',
    k: '黒',
    name: 'Hắc Thiểm Đoạt Ấn',
    formula: 'Hắc Thiểm → Reset hồi chiêu & nhân đôi đòn Ấn kế',
    desc: 'Đánh trúng Hắc Thiểm xóa hồi chiêu ngay, giảm 50% hồi Dung Hợp & đòn Ấn kế phóng thêm bóng chiêu.',
    signs: null,
  },
  {
    id: 'bolt_chase',
    cat: 'synergy',
    k: '閃',
    name: 'Lôi Tốc Truy Kích',
    formula: 'Thiên Châm → Đánh dấu Truy kích tầm gấp đôi',
    desc: 'Trúng Thiên Châm mở khóa W+Shift Truy kích xa tới 46m kèm vụ nổ sét khi vừa áp sát.',
    signs: [1],
  },

  /* ---------- 2. BIẾN CHIÊU (6 thẻ) ---------- */
  {
    id: 'pyre_volley',
    cat: 'morph',
    k: '砲',
    name: 'Hỏa Cầu Đập Đạn',
    formula: 'Hỏa Liên bay chậm → Đấm vào sút văng như đại bác',
    desc: 'Cầu lửa bay chậm và to hơn; đấm (RMB) trúng cầu lửa sẽ sút văng siêu tốc, nổ 1.65x & phá Thủ mạnh.',
    signs: [0],
  },
  {
    id: 'gale_boomerang',
    cat: 'morph',
    k: '旋',
    name: 'Liêm Phong Hồi Toàn',
    formula: 'Liêm Phong bay ra rồi vòng ngược kéo địch lại',
    desc: 'Lưỡi gió đảo chiều quay về phía bạn ở cuối đường bay, kéo kẻ địch trúng đòn vào thẳng tầm đấm.',
    signs: [4],
  },
  {
    id: 'frost_wall',
    cat: 'morph',
    k: '壁',
    name: 'Tường Băng Bật Nảy',
    formula: 'Hàn Nha chắn đạn & làm choáng nặng khi đấm đập vào',
    desc: 'Dải gai Băng dựng trụ chắn đạn địch 3.2s; đấm văng địch đập vào trụ băng gây vỡ băng + choáng 0.7s.',
    signs: [2],
  },
  {
    id: 'wood_launch',
    cat: 'morph',
    k: '昇',
    name: 'Mộc Cọc Bàn Đạp',
    formula: 'Cọc Gỗ hất tung cao mở Không chiến tức thì',
    desc: 'Cọc Gỗ Mộc hất địch bay cao và treo trên không lâu hơn, dễ bấm Space nối combo Không chiến.',
    signs: [3],
  },
  {
    id: 'void_slam',
    cat: 'morph',
    k: '壓',
    name: 'Thương Áp Trọng Lực',
    formula: 'Thương hút chặt hơn rồi dập sập phá Thủ',
    desc: 'Quả cầu Thương tăng 35% lực hút tâm và kết thúc bằng đòn dập trọng lực phá nát thanh Thủ.',
    signs: [5],
  },
  {
    id: 'red_ricochet',
    cat: 'morph',
    k: '彈',
    name: 'Hách Đạn Phản Xạ',
    formula: 'Hách bật nảy 1 lần trên mặt đất/tường rồi nổ rộng',
    desc: 'Cầu Hách bật nảy 1 nhịp trước khi nổ, tăng +30% bán kính xung kích & lực đẩy văng.',
    signs: [6],
  },

  /* ---------- 3. KHẾ ƯỚC (4 thẻ — Hiếm, tối đa 2/trận) ---------- */
  {
    id: 'vow_cqc',
    cat: 'vow',
    k: '近',
    name: 'Khế Ước Cận Chiến',
    formula: '-45% tầm Nhẫn thuật · Liên Hoàn phá Thủ x2 & nổ sóng',
    desc: 'Cắt 45% tầm bay chiêu xa; bù lại Nhẫn thuật tung trong cửa sổ Liên Hoàn phá Thủ x2 và nổ sóng khí.',
    signs: null,
  },
  {
    id: 'vow_parry',
    cat: 'vow',
    k: '絶',
    name: 'Khế Ước Phản Đoạt',
    formula: 'Bỏ Thủ thường · Cửa sổ Parry x2 & hồi full Lướt',
    desc: 'Giữ F không còn đỡ thụ động; bù lại cửa sổ Parry rộng gấp đôi (0.44s) & Parry trúng hồi đầy Lướt.',
    signs: null,
  },
  {
    id: 'vow_phantom',
    cat: 'vow',
    k: '影',
    name: 'Khế Ước Ảnh Sát',
    formula: '-20% Máu tối đa · Lướt xuyên địch chém Phong & Liên Hoàn',
    desc: 'Giảm 20% Máu tối đa; bù lại Lướt sát qua địch tự chém 1 nhát gió và kích hoạt cửa sổ Liên Hoàn ngay.',
    signs: null,
  },
  {
    id: 'vow_focus',
    cat: 'vow',
    k: '貫',
    name: 'Khế Ước Độc Nhãn',
    formula: 'Bỏ bắn chùm · Đòn đơn siêu tốc xuyên Thủ nhẹ',
    desc: 'Mọi chiêu đa tia gom thành 1 đòn duy nhất bay nhanh +45%, xuyên mục tiêu và xuyên qua Thủ thường.',
    signs: null,
  },

  /* ---------- 4. THỂ CHẤT (2 thẻ — nhẹ, không mana) ---------- */
  {
    id: 'phys_footwork',
    cat: 'phys',
    k: '疾',
    name: 'Thân Pháp Ảnh Bộ',
    formula: '+1 lượt Lướt & +10% tốc độ di chuyển',
    desc: 'Tăng độ cơ động khi né đòn và áp sát Thể thuật (không cộng dồn).',
    signs: null,
  },
  {
    id: 'phys_iron',
    cat: 'phys',
    k: '剛',
    name: 'Kiên Cố Chú Giáp',
    formula: '+35% thanh Thủ, hồi Thủ nhanh & giảm đẩy lùi',
    desc: 'Thanh Thủ bền hơn, hồi nhanh hơn 35% và giảm 35% lực đẩy lùi khi trúng đòn.',
    signs: null,
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map(c => [c.id, c]));

export function countVows(ownedIds) {
  let n = 0;
  for (const id of ownedIds) if (CARD_BY_ID[id]?.cat === 'vow') n++;
  return n;
}

/**
 * Roll up to `count` unique skill cards respecting:
 * - No duplicates against ownedIds
 * - Unlocked signs filter (when unlockedSet is passed, e.g. in PvP)
 * - Max 2 Binding Vow cards total in build
 * - Category diversity: at most 1 vow and at most 1 phys per draft hand
 */
export function rollCardChoices({ ownedIds = [], unlockedSet = null, count = 3 } = {}) {
  const owned = new Set(ownedIds);
  const vowCapHit = countVows(ownedIds) >= MAX_VOW_CARDS;
  const eligible = CARDS.filter(c => {
    if (owned.has(c.id)) return false;
    if (c.cat === 'vow' && vowCapHit) return false;
    if (unlockedSet && c.signs && !c.signs.some(s => unlockedSet.has(s))) return false;
    return true;
  });

  // Fisher-Yates shuffle
  const pool = eligible.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picked = [];
  let pickedVow = 0;
  let pickedPhys = 0;

  // Prefer core skill/synergy/morph + at most 1 vow & 1 phys per hand
  for (const c of pool) {
    if (picked.length >= count) break;
    if (c.cat === 'vow' && pickedVow >= 1) continue;
    if (c.cat === 'phys' && pickedPhys >= 1) continue;
    picked.push(c);
    if (c.cat === 'vow') pickedVow++;
    if (c.cat === 'phys') pickedPhys++;
  }

  // Fallback fill if pool was small near late game
  if (picked.length < count) {
    for (const c of pool) {
      if (picked.length >= count) break;
      if (!picked.includes(c)) picked.push(c);
    }
  }

  return picked;
}
