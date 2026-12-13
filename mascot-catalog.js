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
  quest: {name:'冒険フクロウ', verb:'魔法で応援する'},
  clockwork: {name:'ゼンマイねずみ', verb:'歯車を回す'},
  candy: {name:'いちごマカロン', verb:'くるりと舞う'}
};
