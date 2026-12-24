'use strict';
// 申込ページの動画の動き（仕様書 追補-78 ③）
(function () {
  // 声つきの動画：押した処理の中で再生する（iPhone は後から呼ぶと音つきで再生できない）
  var voiceBox = document.getElementById('voice');
  var voice = document.getElementById('movie-koe');
  if (voiceBox && voice) {
    voiceBox.querySelector('summary').addEventListener('click', function (event) {
      event.preventDefault();
      voiceBox.open = !voiceBox.open;
      if (voiceBox.open) {
        var poster = voice.getAttribute('data-poster');
        if (poster) voice.poster = poster;
        var started = voice.play();
        // 再生できなくても操作ボタンがあるので何もしない
        if (started && started.catch) started.catch(function () {});
      } else {
        voice.pause();
      }
    });
    // ほかの方法で閉じたときも止める
    voiceBox.addEventListener('toggle', function () {
      if (!voiceBox.open) voice.pause();
    });
  }

  // くり返しの動画（音なし）
  var loops = Array.prototype.slice.call(document.querySelectorAll('video[data-loop]'));

  // 「視差効果を減らす」設定：自動で動かさず、表紙の絵に戻して操作ボタンを出す
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    loops.forEach(function (video) {
      if (video.autoplay) {
        // 動き始めているかもしれないので、止めて表紙の絵に戻す（load() は動画を読み込むので、動画②には呼ばない）
        video.removeAttribute('autoplay');
        video.preload = 'none';
        video.pause();
        video.load();
      }
      video.controls = true;
    });
    return;
  }

  // 見張れない端末は HTML に書いたとおりのまま
  if (!('IntersectionObserver' in window)) return;

  function playLoop(video) {
    var started = video.play();
    if (started && started.catch) {
      started.catch(function (error) {
        // 端末に自動の再生を断られたときだけ、操作ボタンを出す
        if (error && error.name === 'NotAllowedError') video.controls = true;
      });
    }
  }

  // 画面に4分の1以上入ったら再生、出たら止める
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var video = entry.target;
      // 0.249 は丸めの誤差の分
      if (entry.isIntersecting && entry.intersectionRatio >= 0.249) {
        // 操作ボタンが出ている動画は勝手に再生しない
        if (!video.controls) playLoop(video);
      } else {
        video.pause();
      }
    });
  }, { threshold: 0.25 });

  loops.forEach(function (video) {
    video.controls = false;
    observer.observe(video);
  });
})();
