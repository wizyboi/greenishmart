(function () {
  const themeStorageKey = "greenishmart_theme";
  const motionStorageKey = "greenishmart_reduce_motion";
  const textSizeStorageKey = "greenishmart_text_size";

  function getSettingsControl() {
    let control = document.getElementById("language-picker-host");
    if (!control) {
      control = document.createElement("div");
      control.id = "language-picker-host";
      document.body.appendChild(control);
    }
    const inline = control.classList.contains("language-picker-inline");
    control.className = inline
      ? "site-settings site-settings-inline"
      : "site-settings site-settings-floating";
    control.innerHTML = `
      <button class="settings-trigger" id="settings-toggle" type="button" aria-expanded="false" aria-controls="settings-panel" aria-label="Open settings">
        <i class="fas fa-gear" aria-hidden="true"></i>
        <span>Settings</span>
      </button>
      <section class="settings-panel" id="settings-panel" role="dialog" aria-modal="false" aria-labelledby="settings-title" hidden>
        <header class="settings-header">
          <div><p>Preferences</p><h2 id="settings-title">Settings</h2></div>
          <button type="button" class="settings-close" id="settings-close" aria-label="Close settings"><i class="fas fa-times"></i></button>
        </header>
        <section class="settings-section" aria-labelledby="settings-account-title">
          <h3 id="settings-account-title">Account</h3>
          <p id="settings-account-detail">Sign in to manage your account.</p>
          <div class="settings-account-actions">
            <a id="settings-signin" href="./login.html">Sign in or create an account</a>
            <button type="button" id="settings-signout" hidden>Sign out</button>
          </div>
        </section>
        <section class="settings-section" aria-labelledby="settings-appearance-title">
          <h3 id="settings-appearance-title">Appearance</h3>
          <div class="settings-segmented" role="group" aria-label="Color theme">
            <button type="button" data-theme-choice="light"><i class="fas fa-sun"></i> Light</button>
            <button type="button" data-theme-choice="dark"><i class="fas fa-moon"></i> Dark</button>
            <button type="button" data-theme-choice="system"><i class="fas fa-desktop"></i> System</button>
          </div>
        </section>
        <section class="settings-section" aria-labelledby="settings-language-title">
          <h3 id="settings-language-title">Language</h3>
          <button type="button" class="settings-language-choice" id="language-choice-toggle" aria-expanded="false" aria-controls="google_translate_element">
            <span><i class="fas fa-globe" aria-hidden="true"></i> Page language</span>
            <span id="language-picker-label">English</span>
          </button>
          <div id="google_translate_element" hidden></div>
          <span class="settings-status" id="language-picker-status" aria-live="polite"></span>
        </section>
        <section class="settings-section" aria-labelledby="settings-accessibility-title">
          <h3 id="settings-accessibility-title">Accessibility</h3>
          <div class="settings-row">
            <label for="settings-text-size">Text size</label>
            <select id="settings-text-size">
              <option value="normal">Default</option>
              <option value="large">Large</option>
            </select>
          </div>
          <label class="settings-switch" for="settings-reduce-motion">
            <span>Reduce motion</span>
            <input id="settings-reduce-motion" type="checkbox">
            <span class="settings-switch-track" aria-hidden="true"></span>
          </label>
        </section>
      </section>
    `;
    return control;
  }

  const control = getSettingsControl();
  const toggle = control.querySelector("#settings-toggle");
  const panel = control.querySelector("#settings-panel");
  const closeButton = control.querySelector("#settings-close");
  const mount = control.querySelector("#google_translate_element");
  const languageToggle = control.querySelector("#language-choice-toggle");
  const label = control.querySelector(".language-picker-label");
  const status = control.querySelector("#language-picker-status");
  const accountDetail = control.querySelector("#settings-account-detail");
  const signIn = control.querySelector("#settings-signin");
  const signOut = control.querySelector("#settings-signout");
  const textSizeSelect = control.querySelector("#settings-text-size");
  const reduceMotionToggle = control.querySelector("#settings-reduce-motion");
  let providerReady = false;
  let widgetInitialized = false;
  let languageMenuRequested = false;

  function applyTheme(theme) {
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    const activeTheme =
      theme === "system" ? (prefersDark ? "dark" : "light") : theme;
    document.documentElement.dataset.theme = activeTheme;
    document.documentElement.dataset.themePreference = theme;
    control.querySelectorAll("[data-theme-choice]").forEach((button) => {
      const selected = button.dataset.themeChoice === theme;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function updateAccountSettings() {
    let user = {};
    try {
      user = JSON.parse(localStorage.getItem("greenishmart_user") || "{}");
    } catch {
      user = {};
    }
    const signedIn =
      localStorage.getItem("greenishmart_logged_in") === "true" &&
      Boolean(localStorage.getItem("greenishmart_token"));
    if (signedIn) {
      accountDetail.textContent = user.email || "Signed in";
      signIn.hidden = true;
      signOut.hidden = false;
    } else {
      accountDetail.textContent = "Sign in to sync your wishlist and cart.";
      signIn.hidden = false;
      signOut.hidden = true;
    }
  }

  function openSettings() {
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    updateAccountSettings();
    toggle.focus();
  }

  function closeSettings() {
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    languageToggle.setAttribute("aria-expanded", "false");
    mount.hidden = true;
    control.classList.remove("is-open");
    toggle.focus();
  }

  function openProviderLanguageMenu() {
    const providerButton = mount.querySelector(".goog-te-gadget-simple a");
    if (!providerButton || !providerButton.getBoundingClientRect().height)
      return;
    languageMenuRequested = false;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!panel.hidden && providerButton.isConnected) providerButton.click();
      });
    });
  }

  function updateCurrentLanguage() {
    const providerButton = mount.querySelector(".goog-te-gadget-simple a");
    const selected = providerButton?.textContent
      .replace(/[\u200b\uFEFF▼]/g, "")
      .trim();
    if (selected && selected !== "Select Language") {
      label.textContent = selected;
      status.textContent = `${selected} selected.`;
      languageToggle.setAttribute("aria-expanded", "false");
      mount.hidden = true;
      languageMenuRequested = false;
    }
  }

  const widgetObserver = new MutationObserver(() => {
    updateCurrentLanguage();
    if (languageMenuRequested) openProviderLanguageMenu();
  });
  widgetObserver.observe(mount, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  function initializeLanguageWidget() {
    if (
      !providerReady ||
      widgetInitialized ||
      panel.hidden ||
      !window.google?.translate?.TranslateElement
    ) {
      return;
    }
    widgetInitialized = true;
    new google.translate.TranslateElement(
      {
        pageLanguage: "en",
        autoDisplay: false,
        layout: google.translate.TranslateElement.InlineLayout.SIMPLE,
      },
      "google_translate_element",
    );
    status.textContent = "Choose a language from the list.";
  }

  toggle.addEventListener("click", () => {
    if (panel.hidden) openSettings();
    else closeSettings();
  });
  closeButton.addEventListener("click", closeSettings);

  languageToggle.addEventListener("click", () => {
    const isOpening = mount.hidden;
    mount.hidden = !isOpening;
    languageToggle.setAttribute("aria-expanded", String(isOpening));
    if (!isOpening) return;
    languageMenuRequested = true;
    status.textContent = "Loading language options…";
    initializeLanguageWidget();
    if (widgetInitialized) openProviderLanguageMenu();
  });

  control.querySelectorAll("[data-theme-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      const theme = button.dataset.themeChoice;
      localStorage.setItem(themeStorageKey, theme);
      applyTheme(theme);
    });
  });
  textSizeSelect.addEventListener("change", () => {
    document.documentElement.dataset.textSize = textSizeSelect.value;
    localStorage.setItem(textSizeStorageKey, textSizeSelect.value);
  });
  reduceMotionToggle.addEventListener("change", () => {
    document.documentElement.classList.toggle(
      "reduce-motion",
      reduceMotionToggle.checked,
    );
    localStorage.setItem(motionStorageKey, String(reduceMotionToggle.checked));
  });
  signOut.addEventListener("click", () => {
    [
      "greenishmart_user",
      "greenishmart_token",
      "greenishmart_logged_in",
      "greenishmart_wishlist",
      "greenishmart_cart",
      "greenishmart_commerce_owner",
    ].forEach((key) => localStorage.removeItem(key));
    window.location.reload();
  });

  const savedTheme = localStorage.getItem(themeStorageKey) || "system";
  applyTheme(savedTheme);
  textSizeSelect.value = localStorage.getItem(textSizeStorageKey) || "normal";
  document.documentElement.dataset.textSize = textSizeSelect.value;
  reduceMotionToggle.checked =
    localStorage.getItem(motionStorageKey) === "true";
  document.documentElement.classList.toggle(
    "reduce-motion",
    reduceMotionToggle.checked,
  );
  updateAccountSettings();
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => {
      if (localStorage.getItem(themeStorageKey) === "system")
        applyTheme("system");
    });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      closeSettings();
    }
  });
  document.addEventListener("click", (event) => {
    if (!panel.hidden && !control.contains(event.target)) closeSettings();
  });

  window.googleTranslateElementInit = function () {
    providerReady = true;
    initializeLanguageWidget();
  };

  const providerScript = document.createElement("script");
  providerScript.src =
    "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
  providerScript.async = true;
  providerScript.onerror = function () {
    status.textContent = "Translation service is unavailable. Try again later.";
  };
  document.head.appendChild(providerScript);
})();
