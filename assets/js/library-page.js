(function () {
  const shelf = document.querySelector("[data-library-shelf]");
  const mangaShelf = document.querySelector("[data-library-manga]");
  const mangaEmpty = document.querySelector("[data-manga-empty]");
  const mangaCount = document.querySelector("[data-library-manga-count]");
  const updated = document.querySelector("[data-library-updated]");
  const count = document.querySelector("[data-library-count]");
  const card = document.querySelector("[data-library-card]");

  if (!shelf || !card) {
    return;
  }

  const fields = {
    title: card.querySelector("[data-book-title]"),
    author: card.querySelector("[data-book-author]"),
    status: card.querySelector("[data-book-status]"),
    genre: card.querySelector("[data-book-genre]"),
    note: card.querySelector("[data-book-note]"),
    linkWrap: card.querySelector("[data-book-link-wrap]"),
    link: card.querySelector("[data-book-link]"),
  };

  const colors = [
    ["#8a2638", "#d7ad4b"],
    ["#1f5b6d", "#f0cf77"],
    ["#2e6b52", "#e5c45c"],
    ["#7a3f7d", "#f0bf7a"],
    ["#9b5533", "#f3d27b"],
    ["#45568b", "#e8bf64"],
  ];

  const readMonthOrder = new Map(
    [
      "december",
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
    ].flatMap((month, index) => [
      [month, index],
      [month.slice(0, 3), index],
    ]),
  );

  function normalizeCatalogue(data) {
    if (Array.isArray(data)) {
      return { books: data, updated: "" };
    }

    if (data && Array.isArray(data.books)) {
      return {
        books: data.books,
        updated: data.updated || data.lastUpdated || "",
      };
    }

    return { books: [], updated: "" };
  }

  function placeholderBooks() {
    return Array.from({ length: 12 }, (_, index) => {
      const pair = colors[index % colors.length];
      return {
        title: "book slot",
        author: "waiting for json",
        status: "empty shelf",
        genre: "-",
        note: "This shelf is ready for the catalogue.",
        color: pair[0],
        accent: pair[1],
        placeholder: true,
      };
    });
  }

  function text(value, fallback) {
    return value == null || value === "" ? fallback : String(value);
  }

  function monthRank(book, fallback) {
    const month = text(book.readMonth || book.month || book.shortTitle, "")
      .trim()
      .toLowerCase();

    return readMonthOrder.has(month) ? readMonthOrder.get(month) : fallback;
  }

  function sortBooks(books) {
    return books
      .map((book, index) => ({ book, index }))
      .sort((a, b) => monthRank(a.book, a.index) - monthRank(b.book, b.index) || a.index - b.index)
      .map(({ book }) => book);
  }

  function setCard(book) {
    fields.title.textContent = text(book.title, "untitled");
    fields.author.textContent = text(book.author, "unknown");
    fields.status.textContent = text(book.status, "shelved");
    fields.genre.textContent = text(book.genre, "-");
    fields.note.textContent = text(book.note, "");

    if (book.link) {
      fields.link.href = book.link;
      fields.link.textContent = text(book.linkLabel, "open link");
      fields.linkWrap.hidden = false;
    } else {
      fields.link.removeAttribute("href");
      fields.linkWrap.hidden = true;
    }
  }

  function makeBook(book, index) {
    const button = document.createElement("button");
    const pair = colors[index % colors.length];
    button.type = "button";
    button.className = "library-book";
    button.style.setProperty("--book-color", book.color || pair[0]);
    button.style.setProperty("--book-accent", book.accent || pair[1]);
    button.setAttribute("aria-label", text(book.title, "book"));
    if (!book.placeholder) {
      button.setAttribute("aria-controls", card.id);
      button.setAttribute("aria-pressed", "false");
    }

    if (book.placeholder) {
      button.classList.add("is-placeholder");
      button.tabIndex = -1;
    }

    if (book.cover) {
      const image = document.createElement("img");
      image.src = book.cover;
      image.alt = "";
      image.loading = "lazy";
      button.appendChild(image);
    }

    const month = text(book.readMonth || book.month, "").trim();
    if (month || !book.cover) {
      const label = document.createElement("span");
      label.textContent = month ? month.slice(0, 3) : text(book.shortTitle || book.title, "book");
      if (month) {
        label.title = month;
      }
      button.appendChild(label);
    }

    button.addEventListener("click", () => {
      if (book.placeholder) {
        return;
      }

      selectBook(book, button);
      if (card.getBoundingClientRect().top < 0 || card.getBoundingClientRect().bottom > window.innerHeight) {
        card.scrollIntoView({ block: "nearest" });
      }
      card.focus({ preventScroll: true });
    });

    return button;
  }

  function selectBook(book, button) {
    for (const section of [shelf, mangaShelf].filter(Boolean)) {
      section.querySelectorAll(".is-active").forEach((item) => {
        item.classList.remove("is-active");
        item.setAttribute("aria-pressed", "false");
      });
    }
    button.classList.add("is-active");
    button.setAttribute("aria-pressed", "true");
    setCard(book);
  }

  function isManga(book) {
    const format = text(book.format, "").trim().toLowerCase();
    const genre = text(book.genre, "").toLowerCase();
    return format === "manga" || genre.split(/[/,;|]/).some((part) => part.trim() === "manga");
  }

  function render(catalogue) {
    const ordered = sortBooks(catalogue.books.filter((book) => book && typeof book === "object"));
    const manga = mangaShelf ? ordered.filter(isManga) : [];
    const books = mangaShelf ? ordered.filter((book) => !isManga(book)) : ordered;
    const hasBooks = ordered.length > 0;
    shelf.replaceChildren(...(books.length ? books : placeholderBooks()).map(makeBook));
    if (mangaShelf && mangaEmpty) {
      mangaEmpty.hidden = manga.length > 0;
      mangaShelf.replaceChildren(mangaEmpty, ...manga.map(makeBook));
    }
    if (mangaCount) {
      mangaCount.textContent = `${manga.length} ${manga.length === 1 ? "title" : "titles"}`;
    }

    if (updated) {
      updated.textContent = catalogue.updated
        ? `last updated: ${catalogue.updated}`
        : hasBooks
          ? "last updated: soon"
          : "last updated: catalogue soon";
    }

    if (count) {
      count.textContent = `${books.length} ${books.length === 1 ? "book" : "books"}`;
    }

    const first = books[0] || manga[0];
    const firstButton = (books.length ? shelf : mangaShelf)?.querySelector(".library-book:not(.is-placeholder)");
    if (first && firstButton) {
      selectBook(first, firstButton);
    } else {
      setCard(placeholderBooks()[0]);
    }
  }

  fetch("books.json", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : []))
    .then((data) => render(normalizeCatalogue(data)))
    .catch(() => render({ books: [], updated: "" }));
})();
