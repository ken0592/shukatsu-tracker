// Seconds, shared by the playback controller and the pose functions.
export const actionDuration = { idle: 0, dress: 1.3, greet: 2.5, signature: 3, celebrate: 3.2, encourage: 2.8 };

// The theme controls use these keys for both the model and its matching poster.
export const companions = {
  spring: {name:'桜うさぎ', verb:'ぴょんと跳ぶ'},
  summer: {name:'ペンギン', verb:'ひと泳ぎする'},
  autumn: {name:'もみじ狐', verb:'おじぎする'},
  winter: {name:'シマエナガ', verb:'羽ばたく'},
  skeleton: {name:'クリスタルクラゲ', verb:'光を放つ'},
  cyberpunk: {name:'ロボ猫', verb:'スキャンする'},
  quest: {name:'魔法の書', verb:'ページをめくる'},
  clockwork: {name:'星の天球儀', verb:'星を巡らせる'},
  candy: {name:'いちごマカロン', verb:'クッキーの舞'}
};
