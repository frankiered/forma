/* Runs inside the page the person has open. It reads, and changes nothing.
   The share extension and the in-app browser use the same file. */
var PageReader = function () {};
PageReader.prototype = {
  limit: 3500000,
  page: function () {
    var root = document.documentElement;
    return {
      url: String(document.URL || ''),
      title: String(document.title || ''),
      html: root ? String(root.outerHTML).slice(0, this.limit) : ''
    };
  },
  run: function (request) { request.completionFunction(this.page()); },
  finalize: function () {}
};
var ExtensionPreprocessingJS = new PageReader();
