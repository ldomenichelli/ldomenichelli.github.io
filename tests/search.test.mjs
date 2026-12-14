import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../search/index.html", import.meta.url), "utf8");
const scriptPath = html.match(/src=["']?(\/assets\/js\/search\.[a-f0-9]+\.js)/)[1];
const source = readFileSync(new URL(`..${scriptPath}`, import.meta.url), "utf8");
const pages = [
  { title: 'First "geometry" note', permalink: "/posts/first/", content: "Geometry" },
  { title: "Second geometry note", permalink: "/posts/second/", content: "Geometry" },
  { title: "Oolong tea", permalink: "/random/tea/", content: "Oolong" }
];

function searchPage() {
  const document = {
    activeElement: null,
    listeners: new Map(),
    addEventListener(type, handler) { this.listeners.set(type, handler); }
  };

  class Element {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.listeners = new Map();
      this.attributes = {};
      this.className = "";
      this.value = "";
      this.classList = {
        add: (value) => { this.className = [...new Set([...this.className.split(" "), value])].join(" ").trim(); },
        remove: (value) => { this.className = this.className.split(" ").filter((item) => item !== value).join(" "); }
      };
    }
    append(...children) {
      children.forEach((child) => { child.parentElement = this; this.children.push(child); });
    }
    replaceChildren(...children) {
      this.children.forEach((child) => { child.parentElement = null; });
      this.children = [];
      this.append(...children);
    }
    querySelectorAll(selector) {
      const descendants = this.children.flatMap((child) => [child, ...child.querySelectorAll("*")]);
      return descendants.filter((child) => selector === "*" || (selector === "a" ? child.tagName === "A" : child.className.split(" ").includes(selector.slice(1))));
    }
    contains(element) { return this === element || this.children.some((child) => child.contains(element)); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, handler) { this.listeners.set(type, handler); }
    dispatch(type) { this.listeners.get(type)?.({ target: this }); }
    focus() { document.activeElement = this; this.dispatch("focus"); }
    click() { this.clicked = true; }
  }

  const input = new Element("input");
  const results = new Element("ul");
  const searchbox = new Element("div");
  searchbox.append(input, results);
  document.getElementById = (id) => ({ searchInput: input, searchResults: results, searchbox })[id];
  document.createElement = (tagName) => new Element(tagName);
  let request;
  class XMLHttpRequest {
    constructor() { request = this; }
    open(method, url) { this.method = method; this.url = url; }
    send() { this.sent = true; }
  }
  vm.runInNewContext(source, { document, XMLHttpRequest, console });

  return {
    input,
    results,
    document,
    load() {
      assert.equal(request.sent, true);
      request.readyState = 4;
      request.status = 200;
      request.responseText = JSON.stringify(pages);
      request.onreadystatechange();
    },
    enter(value) { input.value = value; input.dispatch("input"); },
    key(key) {
      const event = { key, prevented: false, preventDefault() { this.prevented = true; } };
      document.listeners.get("keydown")(event);
      return event;
    }
  };
}

test("search reacts to pasted or completed input without a keyup event", () => {
  const page = searchPage();
  page.load();
  page.enter("geometry");
  assert.equal(page.results.children.length, 2);
  assert.equal(page.results.querySelectorAll("a")[0].attributes["aria-label"], 'First "geometry" note');
  page.enter("oolong");
  assert.equal(page.results.children.length, 1);
  assert.equal(page.results.querySelectorAll("a")[0].href, "/random/tea/");
  page.enter("");
  assert.equal(page.results.children.length, 0);
});

test("search executes the latest query when the delayed index arrives", () => {
  const page = searchPage();
  page.enter("geometry");
  page.enter("oolong");
  assert.equal(page.results.children.length, 0);
  page.load();
  assert.equal(page.results.children.length, 1);
  assert.equal(page.results.querySelectorAll("a")[0].href, "/random/tea/");
});

test("keyboard navigation and Escape work after results change", () => {
  const page = searchPage();
  page.load();
  page.enter("geometry");
  page.input.focus();
  const links = page.results.querySelectorAll("a");
  assert.equal(page.key("ArrowDown").prevented, true);
  assert.equal(page.document.activeElement, links[0]);
  page.key("ArrowDown");
  assert.equal(page.document.activeElement, links[1]);
  page.key("ArrowUp");
  assert.equal(page.document.activeElement, links[0]);
  page.key("ArrowUp");
  assert.equal(page.document.activeElement, page.input);
  page.enter("oolong");
  page.key("ArrowDown");
  const teaLink = page.results.querySelectorAll("a")[0];
  assert.equal(page.document.activeElement, teaLink);
  page.key("ArrowRight");
  assert.equal(teaLink.clicked, true);
  page.key("Escape");
  assert.equal(page.input.value, "");
  assert.equal(page.results.children.length, 0);
  assert.equal(page.document.activeElement, page.input);
});
