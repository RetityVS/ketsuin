/* ============================================================
   Ketsuin — Hệ Thống Thẻ Bài Thống Nhất (PvP & PvE)
   - Thẻ Cơ Chế (slotted: true, 5 ô Build): Thể×Nhẫn, Biến Chiêu, Khế Ước (hiếm)
   - Thẻ Sinh Tồn & Thuật Thức (slotted: false, cộng thẳng chỉ số, có giới hạn)
   ============================================================ */

export const MAX_BUILD_SLOTS = 5;
export const MAX_VOW_CARDS = 2;

export const CARD_CATS = {
  synergy: { label: 'THỂ × NHẪN', cls: 'cat-synergy' },
  morph:   { label: 'BIẾN CHIÊU', cls: 'cat-morph' },
  vow:     { label: 'KHẾ ƯỚC',    cls: 'cat-vow' },
  surv:    { label: 'SINH TỒN',   cls: 'cat-surv' },
  tech:    { label: 'THUẬT THỨC', cls: 'cat-tech' },
  phys:    { label: 'SINH TỒN',   cls: 'cat-surv' },
};

export const CARDS = [
  /* ---------- 1. THỂ × NHẪN (6 thẻ — 5 ô Build) ---------- */
  {
    id: 'fire_detonate',
    cat: 'synergy',
    slotted: true,
    weight: 1.15,
    k: '爆',
    name: 'Dẫn Hỏa Quyền',
    formula: 'Hỏa Liên gắn Ấn → Đấm kích nổ hất tung',
    desc: 'Trúng Hỏa Liên để lại Dấu Lửa 5s. Cú đấm kế tiếp kích nổ hất tung & mở Liên Hoàn.',
    signs: [0],
  },
  {
    id: 'parry_bolt',
    cat: 'synergy',
    slotted: true,
    weight: 1.15,
    k: '返',
    name: 'Phản Lôi Giáp',
    formula: 'Parry trúng → Tự giật 2 tia Thiên Châm',
    desc: 'Phản đòn (F) thành công lập tức giật 2 tia sét gây choáng kẻ tấn công.',
    signs: [1],
  },
  {
    id: 'slam_frost',
    cat: 'synergy',
    slotted: true,
    weight: 1.15,
    k: '墜',
    name: 'Không Kích Hàn Nha',
    formula: 'Đập đất Không chiến → Bung vòng 6 gai Băng',
    desc: 'Đòn Đập Giáng bung vòng gai Hàn Nha bán kính 5.5m đóng băng địch xung quanh.',
    signs: [2],
  },
  {
    id: 'sub_bomb',
    cat: 'synergy',
    slotted: true,
    weight: 1.15,
    k: '替',
    name: 'Thế Thân Bộc Phá',
    formula: 'Thế Thân → Khúc gỗ nổ sau 0.45s',
    desc: 'Khúc gỗ Thế Thân (Shift) phát nổ xung kích sau 0.45s, hất văng & làm choáng địch.',
    signs: null,
  },
  {
    id: 'bf_free_sign',
    cat: 'synergy',
    slotted: true,
    weight: 1.15,
    k: '黒',
    name: 'Hắc Thiểm Đoạt Ấn',
    formula: 'Hắc Thiểm → Xóa CD & nhân đôi đòn Ấn kế',
    desc: 'Trúng Hắc Thiểm xóa hồi chiêu ngay, giảm 50% hồi Dung Hợp & đòn Ấn kế phóng thêm bóng.',
    signs: null,
  },
  {
    id: 'bolt_chase',
    cat: 'synergy',
    slotted: true,
    weight: 1.15,
    k: '閃',
    name: 'Lôi Tốc Truy Kích',
    formula: 'Thiên Châm → Đánh dấu Truy kích 46m',
    desc: 'Trúng Thiên Châm mở W+Shift Truy kích tầm gấp đôi kèm vụ nổ sét khi áp sát.',
    signs: [1],
  },

  /* ---------- 2. BIẾN CHIÊU (6 thẻ — 5 ô Build) ---------- */
  {
    id: 'pyre_volley',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '砲',
    name: 'Hỏa Cầu Đập Đạn',
    formula: 'Hỏa Liên bay chậm → Đấm sút như đại bác',
    desc: 'Cầu lửa bay chậm & to hơn; đấm (RMB) vào sẽ sút văng siêu tốc, nổ 1.65x & phá Thủ mạnh.',
    signs: [0],
  },
  {
    id: 'gale_boomerang',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '旋',
    name: 'Liêm Phong Hồi Toàn',
    formula: 'Lưỡi gió bay ra rồi vòng ngược kéo địch',
    desc: 'Liêm Phong đảo chiều quay về cuối đường bay, kéo địch trúng đòn vào thẳng tầm đấm.',
    signs: [4],
  },
  {
    id: 'frost_wall',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '壁',
    name: 'Tường Băng Bật Nảy',
    formula: 'Hàn Nha dựng trụ chắn đạn & gây vỡ băng',
    desc: 'Dựng trụ băng chắn đạn 3.2s; đấm địch đập vào trụ gây vỡ băng + choáng 0.7s.',
    signs: [2],
  },
  {
    id: 'wood_launch',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '昇',
    name: 'Mộc Cọc Bàn Đạp',
    formula: 'Cọc Gỗ hất tung cao mở Không chiến',
    desc: 'Cọc Gỗ Mộc hất địch bay cao và treo trên không lâu hơn, dễ bấm Space nối combo.',
    signs: [3],
  },
  {
    id: 'void_slam',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '壓',
    name: 'Thương Áp Trọng Lực',
    formula: 'Thương hút +35% rồi dập phá Thủ',
    desc: 'Quả cầu Thương hút chặt hơn và kết thúc bằng đòn dập trọng lực phá nát thanh Thủ.',
    signs: [5],
  },
  {
    id: 'red_ricochet',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '彈',
    name: 'Hách Đạn Phản Xạ',
    formula: 'Hách bật nảy 1 nhịp rồi nổ rộng +30%',
    desc: 'Cầu Hách nảy trên mặt đất/tường trước khi nổ, tăng 30% bán kính & lực đẩy văng.',
    signs: [6],
  },
  {
    id: 'earth_fortress',
    cat: 'morph',
    slotted: true,
    weight: 1.15,
    k: '堡',
    name: 'Thổ Lưu Liên Thành',
    formula: 'Dựng 2 Tường Đá chữ V · Đấm vỡ bắn 11 mảnh đá',
    desc: 'Thổ Lưu Bích dựng liền 2 bức tường che góc rộng; đấm (RMB) vỡ tường xả mưa đá xuyên Thủ.',
    signs: [7],
  },

  /* ---------- 3. KHẾ ƯỚC (4 thẻ — Hiếm, tỷ lệ thấp, tối đa 2/trận) ---------- */
  {
    id: 'vow_cqc',
    cat: 'vow',
    slotted: true,
    weight: 0.25,
    k: '近',
    name: 'Khế Ước Cận Chiến',
    formula: '-45% tầm xa · Liên Hoàn phá Thủ x2',
    desc: 'Cắt tầm bay chiêu xa; bù lại đòn Liên Hoàn phá Thủ x2 & nổ sóng khí.',
    signs: null,
  },
  {
    id: 'vow_parry',
    cat: 'vow',
    slotted: true,
    weight: 0.25,
    k: '絶',
    name: 'Khế Ước Phản Đoạt',
    formula: 'Bỏ Thủ thường · Parry x2 & hồi Lướt',
    desc: 'Không đỡ giữ F; cửa sổ Parry rộng gấp đôi (0.44s) & Parry trúng hồi đầy Lướt.',
    signs: null,
  },
  {
    id: 'vow_phantom',
    cat: 'vow',
    slotted: true,
    weight: 0.25,
    k: '影',
    name: 'Khế Ước Ảnh Sát',
    formula: '-20% Máu · Lướt qua địch chém Phong',
    desc: 'Giảm 20% Máu tối đa; Lướt sát địch tự chém gió & kích hoạt Liên Hoàn.',
    signs: null,
  },
  {
    id: 'vow_focus',
    cat: 'vow',
    slotted: true,
    weight: 0.25,
    k: '貫',
    name: 'Khế Ước Độc Nhãn',
    formula: 'Gom đòn đơn · Bay +45% & xuyên Thủ',
    desc: 'Bỏ bắn chùm; gom thành 1 đòn siêu tốc xuyên mục tiêu & xuyên Thủ thường.',
    signs: null,
  },

  /* ---------- 4. SINH TỒN · HỒI MÁU (6 thẻ — Cộng thẳng chỉ số) ---------- */
  {
    id: 'surv_rct',
    cat: 'surv',
    slotted: false,
    weight: 1.10,
    k: '癒',
    name: 'Phản Chuyển Thuật',
    formula: 'Hồi phục thụ động +2.5 HP/giây',
    desc: 'Tự hồi Sinh Lực liên tục theo thời gian (tối đa 10 HP/giây).',
    signs: null,
    canPick: (m) => m.hpRegen < 9.9,
    apply: (m, p, isPvp) => { m.hpRegen = Math.min(10, +(m.hpRegen + (isPvp ? 2.5 : 3.2)).toFixed(2)); },
  },
  {
    id: 'surv_vital',
    cat: 'surv',
    slotted: false,
    weight: 1.10,
    k: '命',
    name: 'Cường Hóa Thể Chất',
    formula: '+Máu tối đa & hồi máu ngay lập tức',
    desc: 'Tăng +50 HP tối đa (PvE +35) và hồi ngay lượng máu lớn.',
    signs: null,
    canPick: (m, isPvp) => m.hp < (isPvp ? 590 : 280),
    apply: (m, p, isPvp, recalc) => {
      m.hpBonus = (m.hpBonus || 0) + (isPvp ? 50 : 35);
      recalc();
      p.hp = isPvp ? Math.min(m.hp, p.hp + 75) : m.hp;
    },
  },
  {
    id: 'surv_leech',
    cat: 'surv',
    slotted: false,
    weight: 0.95,
    k: '砕',
    name: 'Băng Hồn Hút Huyết',
    formula: 'Phá băng / hạ địch hồi +8 Sinh Lực',
    desc: 'Vỡ đóng băng hoặc tiêu diệt địch hồi ngay Sinh Lực (cộng dồn tối đa 24).',
    signs: null,
    canPick: (m) => m.leech < 24,
    apply: (m) => { m.leech = Math.min(24, m.leech + 8); },
  },
  {
    id: 'surv_armor',
    cat: 'surv',
    slotted: false,
    weight: 1.00,
    k: '氷',
    name: 'Băng Giáp',
    formula: 'Giảm 12% sát thương trong 2s sau khi Lướt',
    desc: 'Lướt tạo lớp giáp băng giảm sát thương nhận vào (tối đa 36%).',
    signs: null,
    canPick: (m) => m.dashDr < 0.35,
    apply: (m) => { m.dashDr = Math.min(0.36, +(m.dashDr + 0.12).toFixed(2)); },
  },
  {
    id: 'surv_footwork',
    cat: 'surv',
    slotted: false,
    weight: 1.00,
    k: '疾',
    name: 'Thuấn Bộ',
    formula: '+1 lượt Lướt & +7% tốc độ chạy',
    desc: 'Tăng số lần Lướt (tối đa 4) và tốc độ di chuyển (tối đa +28%).',
    signs: null,
    canPick: (m) => m.dash < 4 || m.speed < 1.26,
    apply: (m, p) => {
      if (m.dash < 4) { m.dash++; p.dash = Math.min(m.dash, p.dash + 1); }
      m.speed = Math.min(1.28, +(m.speed * 1.07).toFixed(3));
    },
  },
  {
    id: 'surv_iron',
    cat: 'surv',
    slotted: false,
    weight: 0.95,
    k: '剛',
    name: 'Kiên Cố Chú Giáp',
    formula: '+30 thanh Thủ, hồi Thủ nhanh & giảm đẩy lùi',
    desc: 'Tăng độ bền thanh Thủ (tối đa 190) và giảm 35% lực đẩy lùi.',
    signs: null,
    canPick: (m) => (m.guardMax || 100) < 190,
    apply: (m, p) => {
      m.guardMax = Math.min(190, (m.guardMax || 100) + 30);
      m.ironGuard = (m.ironGuard || 0) + 1;
      p.guard = Math.min(m.guardMax, p.guard + 30);
    },
  },

  /* ---------- 5. THUẬT THỨC (16 thẻ — Nâng cấp chiêu & chỉ số, mana nerf nhẹ) ---------- */
  {
    id: 'tech_pyre',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '炎',
    name: 'Lửa Cháy Lan',
    formula: 'Hỏa Liên nổ rộng +25% & đốt lâu hơn',
    desc: 'Mở rộng bán kính vụ nổ Hỏa Liên và kéo dài thời gian thiêu đốt.',
    signs: [0],
    canPick: (m) => m.pyreR < 1.85,
    apply: (m) => { m.pyreR = Math.min(1.9, +(m.pyreR * 1.25).toFixed(3)); m.burn = Math.min(2.4, +(m.burn * 1.35).toFixed(3)); },
  },
  {
    id: 'tech_thunder',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '雷',
    name: 'Thiên Lôi Phân Nhánh',
    formula: 'Thiên Châm nhảy +2 mục tiêu & +12% sát thương',
    desc: 'Tia sét lan thêm nhiều kẻ địch và tăng sát thương Thiên Châm.',
    signs: [1],
    canPick: (m) => m.chains < 8,
    apply: (m) => { m.chains = Math.min(8, m.chains + 2); m.thunder = Math.min(1.6, +(m.thunder * 1.12).toFixed(3)); },
  },
  {
    id: 'tech_fangs',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '氷',
    name: 'Hàn Nha Tách Đôi',
    formula: 'Hàn Nha phóng thêm +2 dải gai băng',
    desc: 'Mở rộng hình quạt gai băng giúp dễ đóng băng diện rộng.',
    signs: [2],
    canPick: (m) => m.fangs < 7,
    apply: (m) => { m.fangs = Math.min(7, m.fangs + 2); },
  },
  {
    id: 'tech_gale',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '風',
    name: 'Bão Liêm Phong',
    formula: 'Liêm Phong chém thêm +2 lưỡi gió',
    desc: 'Tăng số lưỡi dao gió phóng ra mỗi lần tung Liêm Phong.',
    signs: [4],
    canPick: (m) => m.blades < 7,
    apply: (m) => { m.blades = Math.min(7, m.blades + 2); },
  },
  {
    id: 'tech_pull',
    cat: 'tech',
    slotted: false,
    weight: 0.90,
    k: '蒼',
    name: 'Thương Hấp Lực',
    formula: 'Tầm hút của Thương tăng +35%',
    desc: 'Quả cầu Thương kéo kẻ địch ở xa hơn về tâm vụ nổ.',
    signs: [5],
    canPick: (m) => m.pull < 2.2,
    apply: (m) => { m.pull = Math.min(2.25, +(m.pull * 1.35).toFixed(3)); },
  },
  {
    id: 'tech_pearls',
    cat: 'tech',
    slotted: false,
    weight: 0.90,
    k: '蒼',
    name: 'Liên Hoàn Thương',
    formula: 'Thương phóng thêm +1 quả cầu hút',
    desc: 'Triệu hồi thêm cầu trọng lực khi tung Thương.',
    signs: [5],
    canPick: (m) => m.pearls < 5,
    apply: (m) => { m.pearls = Math.min(5, m.pearls + 1); },
  },
  {
    id: 'tech_red',
    cat: 'tech',
    slotted: false,
    weight: 0.90,
    k: '赫',
    name: 'Cực Phiên Hách',
    formula: 'Hách nổ rộng +30%, đẩy & sát thương mạnh hơn',
    desc: 'Cường hóa uy lực và tầm xung kích của Hách.',
    signs: [6],
    canPick: (m) => m.redPow < 2.1,
    apply: (m) => { m.redPow = Math.min(2.15, +(m.redPow * 1.30).toFixed(3)); },
  },
  {
    id: 'tech_earth',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '土',
    name: 'Thổ Mạch Kiên Cố',
    formula: 'Tường Đá & Giáp Thổ bền hơn +35%',
    desc: 'Kéo dài thời gian tồn tại của Tường Đá, La Sinh Môn và các chiêu Giáp Thổ.',
    signs: [7],
    canPick: (m) => (m.earthDur || 1) < 1.85,
    apply: (m) => { m.earthDur = Math.min(1.90, +((m.earthDur || 1) * 1.35).toFixed(3)); },
  },
  {
    id: 'tech_fuse_pow',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '茈',
    name: 'Vô Hạn Cộng Hưởng',
    formula: 'Dung Hợp +15% sát thương & +25% thời gian',
    desc: 'Tăng uy lực và độ bền của mọi chiêu Dung Hợp (E).',
    signs: null,
    canPick: (m) => m.fuseDmg < 1.65,
    apply: (m) => { m.fuseDmg = Math.min(1.65, +(m.fuseDmg * 1.15).toFixed(3)); m.fuseDur = Math.min(1.85, +(m.fuseDur * 1.25).toFixed(3)); },
  },
  {
    id: 'tech_fuse_cd',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '合',
    name: 'Tâm Ấn Liền Mạch',
    formula: 'Giảm 15% hồi chiêu Dung Hợp',
    desc: 'Tung chiêu Dung Hợp (E) thường xuyên hơn (tối đa -45%).',
    signs: null,
    canPick: (m) => m.fcd > 0.56,
    apply: (m) => { m.fcd = Math.max(0.55, +(m.fcd * 0.85).toFixed(3)); },
  },
  {
    id: 'tech_echo',
    cat: 'tech',
    slotted: false,
    weight: 0.90,
    k: '影',
    name: 'Ảnh Phân Thân',
    formula: 'Mỗi vài chiêu tự phóng thêm 1 bản sao',
    desc: 'Cứ sau vài đòn Ấn sẽ tự động bắn bồi thêm 1 bản sao miễn phí.',
    signs: null,
    canPick: (m) => m.echo < 3,
    apply: (m) => { m.echo = Math.min(3, m.echo + 1); },
  },
  {
    id: 'tech_realm',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '界',
    name: 'Lĩnh Vực Áp Chế',
    formula: '+18% nạp Lãnh Địa & +15% Đọ Lãnh Địa',
    desc: 'Đầy thanh Lãnh Địa nhanh hơn và áp đảo khi đọ Lãnh Địa.',
    signs: null,
    canPick: (m) => m.realm < 1.85,
    apply: (m) => { m.realm = Math.min(1.9, +(m.realm * 1.18).toFixed(3)); m.clashPow = Math.min(1.65, +(m.clashPow * 1.15).toFixed(3)); },
  },
  {
    id: 'tech_dmg',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '力',
    name: 'Trọng Ấn',
    formula: '+10% sát thương toàn bộ chiêu thức',
    desc: 'Tăng sát thương cơ bản cho cả Thể Thuật lẫn Nhẫn Thuật (tối đa +55%).',
    signs: null,
    canPick: (m) => m.dmg < 1.52,
    apply: (m) => { m.dmg = Math.min(1.55, +(m.dmg * 1.10).toFixed(3)); },
  },
  {
    id: 'tech_crit',
    cat: 'tech',
    slotted: false,
    weight: 0.95,
    k: '黒',
    name: 'Hắc Thiểm Chi Nhãn',
    formula: '+8% tỷ lệ Chí Mạng & nổ Hắc Thiểm mạnh hơn',
    desc: 'Tăng tỷ lệ bạo kích (tối đa 38%) và sát thương đòn Hắc Thiểm.',
    signs: null,
    canPick: (m) => m.crit < 0.37,
    apply: (m) => { m.crit = Math.min(0.38, +(m.crit + 0.08).toFixed(3)); m.blackFlash++; },
  },
  {
    id: 'tech_sixeyes',
    cat: 'tech',
    slotted: false,
    weight: 0.85,
    k: '六',
    name: 'Lục Nhãn',
    formula: '-8% hao Chú Lực & +12% tốc độ tụ chiêu',
    desc: 'Giảm nhẹ hao mana khi tung Ấn và tụ chiêu nhanh hơn.',
    signs: null,
    canPick: (m) => m.kiCost > 0.74 || m.chargeSpd < 1.48,
    apply: (m) => { m.kiCost = Math.max(0.72, +(m.kiCost * 0.92).toFixed(3)); m.chargeSpd = Math.min(1.50, +(m.chargeSpd * 1.12).toFixed(3)); },
  },
  {
    id: 'tech_ki',
    cat: 'tech',
    slotted: false,
    weight: 0.80,
    k: '気',
    name: 'Tụ Khí',
    formula: 'Hồi Chú Lực nhanh hơn +16%',
    desc: 'Tăng nhẹ tốc độ hồi phục Chú Lực tự nhiên (tối đa 4.2/s).',
    signs: null,
    canPick: (m) => m.regen < 4.1,
    apply: (m) => { m.regen = Math.min(4.2, +(m.regen * 1.16).toFixed(3)); },
  },
  {
    id: 'tech_sage',
    cat: 'tech',
    slotted: false,
    weight: 0.85,
    k: '仙',
    name: 'Tiên Nhân Chế Độ',
    formula: '+8% tốc chạy, +10% hồi Chú Lực, +10% sát thương',
    desc: 'Cường hóa cân bằng tốc độ, sát thương và hồi Chú Lực nhẹ.',
    signs: null,
    canPick: (m) => m.dmg < 1.52 || m.speed < 1.26,
    apply: (m) => {
      m.speed = Math.min(1.28, +(m.speed * 1.08).toFixed(3));
      m.regen = Math.min(4.2, +(m.regen * 1.10).toFixed(3));
      m.dmg = Math.min(1.55, +(m.dmg * 1.10).toFixed(3));
    },
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map(c => [c.id, c]));

export function countVows(ownedIds) {
  let n = 0;
  for (const id of ownedIds) if (CARD_BY_ID[id]?.cat === 'vow') n++;
  return n;
}

function weightedPickOne(pool) {
  let sum = 0;
  for (const c of pool) sum += (c.weight ?? 1);
  let r = Math.random() * sum;
  for (const c of pool) {
    r -= (c.weight ?? 1);
    if (r <= 0) return c;
  }
  return pool[pool.length - 1];
}

/**
 * Roll up to `count` unique cards with weighted variety:
 * - No duplicates against ownedIds (for slotted mechanic cards)
 * - Respects stat caps via canPick(mods, isPvp) for direct upgrade/survival cards
 * - Unlocked signs filter (PvP)
 * - Vow cards have low weight (0.25), max 1 per hand, max 2 total
 * - Guarantees diverse hand (mix of mechanic + survival/technique when available)
 */
export function rollCardChoices({ ownedIds = [], unlockedSet = null, mods = null, isPvp = false, count = 3 } = {}) {
  const owned = new Set(ownedIds);
  const vowCapHit = countVows(ownedIds) >= MAX_VOW_CARDS;
  const eligible = CARDS.filter(c => {
    if (c.slotted && owned.has(c.id)) return false;
    if (c.cat === 'vow' && vowCapHit) return false;
    if (!c.slotted && c.canPick && mods && !c.canPick(mods, isPvp)) return false;
    if (unlockedSet && c.signs && !c.signs.some(s => unlockedSet.has(s))) return false;
    return true;
  });

  const picked = [];
  const remaining = eligible.slice();
  const catCounts = {};

  const takeFrom = (predicate) => {
    const sub = remaining.filter(predicate);
    if (!sub.length) return false;
    const chosen = weightedPickOne(sub);
    picked.push(chosen);
    catCounts[chosen.cat] = (catCounts[chosen.cat] || 0) + 1;
    const idx = remaining.indexOf(chosen);
    if (idx >= 0) remaining.splice(idx, 1);
    return true;
  };

  // Slot 1: prefer a mechanic card (synergy or morph) when available
  if (count >= 2) takeFrom(c => c.cat === 'synergy' || c.cat === 'morph');
  // Slot 2: prefer a survival or technique upgrade card when available
  if (count >= 2 && picked.length < count) takeFrom(c => c.cat === 'surv' || c.cat === 'tech');

  // Remaining slots: weighted across full pool, max 1 vow & prefer distinct categories
  while (picked.length < count && remaining.length) {
    const ok = takeFrom(c => {
      if (c.cat === 'vow' && (catCounts.vow || 0) >= 1) return false;
      return (catCounts[c.cat] || 0) < 2;
    });
    if (!ok) {
      if (!takeFrom(c => c.cat !== 'vow' || (catCounts.vow || 0) < 1)) break;
    }
  }

  // Shuffle display order so slots aren't predictable
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}
