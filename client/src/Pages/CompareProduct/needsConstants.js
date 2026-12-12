export const NEED_OPTIONS = [
    { id: 'gaming', label: 'Chơi game' },
    { id: 'camera', label: 'Chụp ảnh/quay video' },
    { id: 'battery', label: 'Pin trâu' },
    { id: 'work', label: 'Học tập/văn phòng' },
    { id: 'budget', label: 'Tiết kiệm' },
    { id: 'display', label: 'Màn hình đẹp' },
];

export const NEED_LABEL_MAP = Object.fromEntries(NEED_OPTIONS.map((item) => [item.id, item.label]));
