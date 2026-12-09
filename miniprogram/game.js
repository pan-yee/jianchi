// Dedicated zero-DOM WeChat Mini Game entry for 《剑池灵阵》
if (typeof wx !== 'undefined' && typeof wx.createCanvas === 'function') {
  const sys = wx.getSystemInfoSync();
  const canvas = wx.createCanvas();
  canvas.width = Math.round((sys.windowWidth || 390) * (sys.pixelRatio || 2));
  canvas.height = Math.round((sys.windowHeight || 844) * (sys.pixelRatio || 2));

  wx.showShareMenu && wx.showShareMenu({ withShareTicket: true });
  wx.onShareAppMessage &&
    wx.onShareAppMessage(() => ({
      title: '剑池灵阵 · 江南青玉合成动作塔防，来破我的试炼种子！',
      imageUrl: 'assets/cover-jianchi.jpg',
    }));

  globalThis.__WX_PRIMARY_CANVAS__ = canvas;
  require('./bundle/game.bundle.js');
}
