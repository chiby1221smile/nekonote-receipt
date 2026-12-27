'use strict';
// 申込ページの動画の動き（仕様書 追補-78 ③・追補-81 ③）
(function () {
  // くり返しの動画（音なし）
  var loops = Array.prototype.slice.call(document.querySelectorAll('video[data-loop]'));
  // 見張りの知らせで覚える「画面に4分の1以上入っているか」（loops と同じ並び）
  var shown = loops.map(function () { return false; });
  // 見張れない端末で、声つきを再生する前に動いていた動画
  var resume = [];
  var canWatch = 'IntersectionObserver' in window;

  var voice = document.getElementById('movie-koe');

  function playLoop(video) {
    var started = video.play();
    if (started && started.catch) {
      started.catch(function (error) {
        // 端末に自動の再生を断られたときだけ、操作ボタンを出す
        if (error && error.name === 'NotAllowedError') video.controls = true;
      });
    }
  }

  // 声つきの動画が再生中か
  function voicePlaying() {
    return !!voice && !voice.paused && !voice.ended;
  }

  // 声つきが止まった・終わった：くり返しの動画を戻す
  function restoreLoops() {
    // 知らせが届くまでの間にまた再生されていたら、戻さない
    if (voicePlaying()) return;
    var targets = canWatch ? loops.filter(function (video, i) { return shown[i]; }) : resume;
    targets.forEach(function (video) {
      // 操作ボタンが出ている動画は勝手に再生しない
      if (!video.controls) playLoop(video);
    });
  }

  // 声つきの動画（「視差効果を減らす」や見張れない端末でも同じにするので、下の return より前に登録する）
  if (voice) {
    var frame = voice.parentNode;
    if (frame && frame.classList.contains('tour-frame')) {
      // 読み込んだとき：操作ボタンを外し、再生ボタンの絵を出す
      voice.controls = false;
      voice.setAttribute('tabindex', '0');
      frame.classList.add('ready');

      // 始める（1回目だけ）：押した処理の中で再生する（iPhone は後から呼ぶと音つきで再生できない）
      var start = function (event) {
        if (!frame.classList.contains('ready')) return;
        // ブラウザ自身の「押すと再生／一時停止」と二重にしない
        event.preventDefault();
        frame.classList.remove('ready');
        voice.controls = true;
        var started = voice.play();
        // 再生できなくても操作ボタンがあるので何もしない
        if (started && started.catch) started.catch(function () {});
      };
      voice.addEventListener('click', start);
      voice.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') start(event);
      });
    }

    // 止める
    voice.addEventListener('play', function () {
      if (!canWatch) {
        // 見張れない端末：動いていた物を覚えてから止める
        loops.forEach(function (video) {
          if (!video.paused && resume.indexOf(video) === -1) resume.push(video);
        });
      }
      loops.forEach(function (video) { video.pause(); });
    });
    // 戻す
    voice.addEventListener('pause', restoreLoops);
    voice.addEventListener('ended', restoreLoops);
  }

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

  // 画面に4分の1以上入ったら再生、出たら止める
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var video = entry.target;
      // 0.249 は丸めの誤差の分
      var visible = entry.isIntersecting && entry.intersectionRatio >= 0.249;
      shown[loops.indexOf(video)] = visible;
      if (visible) {
        // 操作ボタンが出ている動画は勝手に再生しない。声つきの再生中も再生しない
        if (!video.controls && !voicePlaying()) playLoop(video);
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
