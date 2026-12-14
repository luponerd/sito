(function () {
  "use strict";

  var cards = Array.prototype.slice.call(document.querySelectorAll("details.card"));

  cards.forEach(function (card) {
    card.addEventListener("toggle", function () {
      if (!card.open) return;

      cards.forEach(function (altra) {
        if (altra !== card && altra.open) altra.open = false;
      });

      if (history.replaceState) {
        history.replaceState(null, "", "#" + card.id);
      }

      setTimeout(function () {
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    });
  });

  if (location.hash) {
    var scelta = document.getElementById(location.hash.slice(1));
    if (scelta && scelta.tagName === "DETAILS") {
      scelta.open = true;
      scelta.scrollIntoView({ block: "center" });
    }
  }
})();
