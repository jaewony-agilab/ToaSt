// Results: autoplay videos while on screen, and switch episodes with the seed pills.
document.addEventListener('DOMContentLoaded', function () {
  function playVideo(v) {
    var p = v.play();
    if (p && typeof p.catch === 'function') { p.catch(function () {}); }
  }

  var taskVideos = document.querySelectorAll('.task-videos video');
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { playVideo(entry.target); } else { entry.target.pause(); }
      });
    }, { threshold: 0.35 });
    taskVideos.forEach(function (v) { observer.observe(v); });
  } else {
    taskVideos.forEach(playVideo);
  }

  document.querySelectorAll('.variant-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var card = btn.closest('.task-card');
      card.querySelectorAll('.variant-btn').forEach(function (b) { b.classList.remove('is-active'); });
      btn.classList.add('is-active');
      [[card.querySelector('.video-fail'), btn.dataset.fail],
       [card.querySelector('.video-success'), btn.dataset.success]].forEach(function (pair) {
        var v = pair[0], src = pair[1];
        if (!v || v.getAttribute('src') === src) { if (v) playVideo(v); return; }
        v.setAttribute('poster', src.replace(/\.mp4$/, '.jpg'));
        v.setAttribute('src', src);
        v.load();
        v.addEventListener('loadeddata', function once() {
          v.removeEventListener('loadeddata', once);
          playVideo(v);
        });
      });
    });
  });
});
