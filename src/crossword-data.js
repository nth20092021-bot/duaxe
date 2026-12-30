export const CROSSWORD_KEYWORD = {
  normalized: 'BANGMAU',
  display: 'BẢNG MÀU',
  letters: ['B', 'A', 'N', 'G', 'M', 'A', 'U'],
};

export const CROSSWORD_KEY_COL = 5;
export const CROSSWORD_TOTAL_COLS = 9;

// Note: Row 2 ("TRANG") keyIndex is 3 ('A'/'Ắ', not 4 'N'); Row 5 ("HTML") keyIndex is 3 ('M', not 4 'L')
// so the highlighted vertical column accurately spells "BANGMAU" (BẢNG MÀU).
export const CROSSWORD_ROWS = [
  {
    id: 1,
    question:
      'Trong hệ màu RGB, Red (Đỏ), Green (Xanh lá) và Blue (Xanh dương) được gọi là ba màu gì? (2 tiếng)',
    answer: 'COBAN',
    displayAnswer: 'CƠ BẢN',
    cells: ['C', 'Ơ', 'B', 'Ả', 'N'],
    keyIndex: 3,
    keyLetter: 'B',
  },
  {
    id: 2,
    question:
      'Trong hệ màu HSL, khi độ sáng (Lightness) đạt giá trị lớn nhất 100% thì cho ra màu gì? (1 tiếng)',
    answer: 'TRANG',
    displayAnswer: 'TRẮNG',
    cells: ['T', 'R', 'Ắ', 'N', 'G'],
    keyIndex: 3,
    keyLetter: 'A',
  },
  {
    id: 3,
    question:
      'Trong HTML, thẻ in đậm (gồm 6 chữ cái) được dùng làm phần tử F tô đỏ ở ví dụ bộ chọn anh em liền kề và anh em của bài học là thẻ gì?',
    answer: 'STRONG',
    displayAnswer: 'STRONG',
    cells: ['S', 'T', 'R', 'O', 'N', 'G'],
    keyIndex: 5,
    keyLetter: 'N',
  },
  {
    id: 4,
    question:
      'Trong hệ màu HSL, thành phần Hue biểu diễn màu sắc trên mô hình hình học nào (với giá trị từ 0° đến 360°)? (2 tiếng)',
    answer: 'VONGTRON',
    displayAnswer: 'VÒNG TRÒN',
    cells: ['V', 'Ò', 'N', 'G', 'T', 'R', 'Ò', 'N'],
    keyIndex: 4,
    keyLetter: 'G',
  },
  {
    id: 5,
    question:
      'Ngôn ngữ đánh dấu tạo cấu trúc các thẻ như div, p, h1, em trước khi định dạng bằng CSS gọi tắt là gì?',
    answer: 'HTML',
    displayAnswer: 'HTML',
    cells: ['H', 'T', 'M', 'L'],
    keyIndex: 3,
    keyLetter: 'M',
  },
  {
    id: 6,
    question:
      'Trong tổ hợp bộ chọn (E F, E > F, E + F, E ~ F), các thẻ E và F trên sơ đồ cây được gọi chung là gì? (2 tiếng)',
    answer: 'PHANTU',
    displayAnswer: 'PHẦN TỬ',
    cells: ['P', 'H', 'Ầ', 'N', 'T', 'Ử'],
    keyIndex: 3,
    keyLetter: 'A',
  },
  {
    id: 7,
    question:
      'Bốn kiểu bộ chọn E F, E > F, E + F, E ~ F đều là tổ hợp các phần tử có ... với nhau. (điền 2 tiếng còn thiếu)',
    answer: 'QUANHE',
    displayAnswer: 'QUAN HỆ',
    cells: ['Q', 'U', 'A', 'N', 'H', 'Ệ'],
    keyIndex: 2,
    keyLetter: 'U',
  },
];

export function normalizeVietnameseAnswer(text) {
  return String(text ?? '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

export function checkRowAnswer(row, guess) {
  return normalizeVietnameseAnswer(guess) === row.answer;
}

export function checkKeywordAnswer(guess) {
  return normalizeVietnameseAnswer(guess) === CROSSWORD_KEYWORD.normalized;
}
