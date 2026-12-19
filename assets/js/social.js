/* Live social feeds on the homepage.
 *
 * Fill in the settings below; anything left blank keeps the simple link fallback.
 *  - youtubeUploads: the channel's uploads playlist id. It is the channel id
 *    (starts "UC") with "UC" swapped for "UU". Shows the newest videos.
 *  - facebookPage: the public Facebook Page address (Page Plugin, free).
 *  - beholdFeedId: the feed id from behold.so (free plan) for the Instagram grid.
 */
(function () {
  var SOCIAL = {
    youtubeUploads: 'UU0KN5RmUCJWtLmNNorY87Xw',
    facebookPage: 'https://www.facebook.com/kingslandchurch',
    beholdFeedId: 'kahahhYkA8dM71zP0qfB'
  };

  function whenNear(el, fn) {
    if (!el) return;
    if (!('IntersectionObserver' in window)) { fn(); return; }
    var io = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); fn(); }
    }, { rootMargin: '400px' });
    io.observe(el);
  }

  function frame(src, title) {
    var f = document.createElement('iframe');
    f.src = src;
    f.title = title;
    f.loading = 'lazy';
    f.setAttribute('allowfullscreen', '');
    f.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    return f;
  }

  // YouTube: newest uploads as a playlist player
  var yt = document.querySelector('#yt-feed .social-frame');
  if (yt && SOCIAL.youtubeUploads) {
    whenNear(yt, function () {
      yt.replaceChildren(frame('https://www.youtube-nocookie.com/embed/videoseries?list=' +
        encodeURIComponent(SOCIAL.youtubeUploads), 'Latest videos from Kingsland Church on YouTube'));
    });
  }

  // Facebook: official Page Plugin timeline
  var fb = document.querySelector('#fb-feed .social-frame');
  if (fb && SOCIAL.facebookPage) {
    whenNear(fb, function () {
      var w = Math.max(180, Math.min(500, Math.round(fb.clientWidth || 340)));
      var h = Math.round(fb.clientHeight || 480);
      fb.replaceChildren(frame('https://www.facebook.com/plugins/page.php?href=' +
        encodeURIComponent(SOCIAL.facebookPage) + '&tabs=timeline&width=' + w + '&height=' + h +
        '&small_header=true&adapt_container_width=true&hide_cover=false&show_facepile=false',
        'Latest posts from Kingsland Church on Facebook'));
    });
  }

  // Instagram: Behold widget replaces the placeholder tiles
  var ig = document.getElementById('insta-feed');
  if (ig && SOCIAL.beholdFeedId) {
    whenNear(ig, function () {
      var s = document.createElement('script');
      s.type = 'module';
      s.src = 'https://w.behold.so/widget.js';
      document.head.appendChild(s);
      var w = document.createElement('behold-widget');
      w.setAttribute('feed-id', SOCIAL.beholdFeedId);
      ig.replaceWith(w);
    });
  }
})();
