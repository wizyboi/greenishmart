const API_BASE = window.location.hostname.endsWith(".vercel.app")
  ? "https://greenishmart-backend.vercel.app/api"
  : `${window.location.protocol}//${window.location.hostname || "127.0.0.1"}:8000/api`;
const API_ORIGIN = new URL(API_BASE).origin;
const PRODUCT_CATEGORY_IMAGES = {
  electronics:
    "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80",
  mobile:
    "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80",
  computing:
    "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=80",
  fashion:
    "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=900&q=80",
  home: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=900&q=80",
  beauty:
    "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=900&q=80",
  gaming:
    "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=900&q=80",
  sports:
    "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=900&q=80",
  accessories:
    "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80",
  kitchen:
    "https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?auto=format&fit=crop&w=900&q=80",
};
const WISHLIST_STORAGE_KEY = "greenishmart_wishlist";
const CART_STORAGE_KEY = "greenishmart_cart";
const COMMERCE_OWNER_STORAGE_KEY = "greenishmart_commerce_owner";
const productCatalog = new Map();
let commerceSyncReady = false;
let commerceSyncTimer = null;
let commerceHasLocalChanges = false;
let commerceInitializationPromise = null;
let wishlistItems = readCommerceStorage(WISHLIST_STORAGE_KEY, []);
let cartItems = readCommerceStorage(CART_STORAGE_KEY, []);
let commerceView = "wishlist";

function readCommerceStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function currentCommerceAccountKey() {
  try {
    const user = JSON.parse(localStorage.getItem("greenishmart_user") || "{}");
    return String(user.email || "")
      .trim()
      .toLowerCase();
  } catch {
    return "";
  }
}

function commerceAuthHeaders() {
  const token = localStorage.getItem("greenishmart_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function saveCommerceStorage(syncRemote = true) {
  localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistItems));
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
  if (syncRemote && commerceSyncReady && currentCommerceAccountKey()) {
    commerceHasLocalChanges = true;
    clearTimeout(commerceSyncTimer);
    commerceSyncTimer = setTimeout(() => {
      syncCommerceState().catch((error) => {
        console.error("Account wishlist/cart sync failed:", error);
        const status = document.getElementById("commerce-status");
        if (status)
          status.textContent =
            "Changes are saved on this device and will sync when the connection returns.";
      });
    }, 300);
  }
}

function mergeCommerceItems(accountItems, guestItems, isCart) {
  const merged = new Map(accountItems.map((item) => [String(item.id), item]));
  for (const guestItem of guestItems) {
    const id = String(guestItem.id);
    const existing = merged.get(id);
    if (existing && isCart) {
      existing.quantity = Math.min(
        99,
        (Number(existing.quantity) || 1) + (Number(guestItem.quantity) || 1),
      );
    } else if (!existing) {
      merged.set(id, guestItem);
    }
  }
  return Array.from(merged.values());
}

async function syncCommerceState() {
  if (!commerceHasLocalChanges || !currentCommerceAccountKey()) return;
  const response = await fetch(`${API_BASE}/shopping-state/`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...commerceAuthHeaders() },
    body: JSON.stringify({ wishlist: wishlistItems, cart: cartItems }),
  });
  if (!response.ok)
    throw new Error("Could not sync shopping state to your account");
  localStorage.setItem(COMMERCE_OWNER_STORAGE_KEY, currentCommerceAccountKey());
  commerceHasLocalChanges = false;
}

async function flushCommerceState() {
  clearTimeout(commerceSyncTimer);
  if (commerceHasLocalChanges) await syncCommerceState();
}

async function loadAccountCommerceState() {
  if (!localStorage.getItem("greenishmart_token")) return false;
  const response = await fetch(`${API_BASE}/shopping-state/`, {
    cache: "no-store",
    headers: commerceAuthHeaders(),
  });
  if (!response.ok) throw new Error("Could not load account shopping state");
  const payload = await response.json();
  const accountState = payload.data || {};
  wishlistItems = Array.isArray(accountState.wishlist)
    ? accountState.wishlist
    : [];
  cartItems = Array.isArray(accountState.cart) ? accountState.cart : [];
  const accountKey = currentCommerceAccountKey();
  if (accountKey) {
    localStorage.setItem(COMMERCE_OWNER_STORAGE_KEY, accountKey);
  }
  commerceSyncReady = true;
  commerceHasLocalChanges = false;
  saveCommerceStorage(false);
  renderCommerceItems();
  return true;
}

async function initializeAccountCommerce() {
  const accountKey = currentCommerceAccountKey();
  if (!accountKey || !localStorage.getItem("greenishmart_token")) return;
  const previousOwner = localStorage.getItem(COMMERCE_OWNER_STORAGE_KEY);
  if (previousOwner && previousOwner.toLowerCase() !== accountKey) {
    wishlistItems = [];
    cartItems = [];
    saveCommerceStorage(false);
  }

  try {
    const response = await fetch(`${API_BASE}/shopping-state/`, {
      cache: "no-store",
      headers: commerceAuthHeaders(),
    });
    if (!response.ok) throw new Error("Could not load account shopping state");
    const payload = await response.json();
    const accountState = payload.data || {};
    const savedWishlist = Array.isArray(accountState.wishlist)
      ? accountState.wishlist
      : [];
    const savedCart = Array.isArray(accountState.cart) ? accountState.cart : [];

    if (previousOwner && previousOwner.toLowerCase() === accountKey) {
      wishlistItems = savedWishlist;
      cartItems = savedCart;
      commerceHasLocalChanges = false;
    } else {
      wishlistItems = mergeCommerceItems(savedWishlist, wishlistItems, false);
      cartItems = mergeCommerceItems(savedCart, cartItems, true);
      commerceHasLocalChanges = true;
    }
    commerceSyncReady = true;
    saveCommerceStorage(false);
    renderCommerceItems();
    if (commerceHasLocalChanges) await syncCommerceState();
  } catch (error) {
    commerceSyncReady = true;
    console.error("Account wishlist/cart sync failed:", error);
    const status = document.getElementById("commerce-status");
    if (status)
      status.textContent =
        "Account sync is unavailable; changes are saved on this device.";
  }
}

function rememberProduct(product, source = "catalog") {
  const id = String(product.id);
  const priceUsd = Number(product.price_usd ?? product.price);
  const item = {
    id,
    name: product.name || "Product",
    priceUsd: Number.isFinite(priceUsd) ? priceUsd : 0,
    imageUrl: resolveProductImage(product),
    category: product.category || "General",
    source,
    available:
      source === "flash"
        ? Number(product.stockTotal || 1) > Number(product.sold || 0)
        : true,
  };
  productCatalog.set(id, item);
  return item;
}

function escapeCommerceText(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function formatUsd(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number.isFinite(amount) ? amount : 0);
}

function updateCommerceCounts() {
  const cartQuantity = cartItems.reduce(
    (total, item) => total + Math.max(0, Number(item.quantity) || 1),
    0,
  );
  const availableTotal = cartItems.reduce(
    (total, item) =>
      total +
      (item.available === false
        ? 0
        : (Number(item.priceUsd) || 0) *
          Math.max(1, Number(item.quantity) || 1)),
    0,
  );
  document.getElementById("wishlist-count").textContent = wishlistItems.length;
  document.getElementById("wishlist-tab-count").textContent =
    wishlistItems.length;
  document.getElementById("cart-count").textContent = cartQuantity;
  document.getElementById("cart-tab-count").textContent = cartQuantity;
  document.getElementById("cart-total").textContent = formatUsd(availableTotal);
  document.getElementById("drawer-cart-total").textContent =
    formatUsd(availableTotal);
}

function renderCommerceItems() {
  const wishlistContainer = document.getElementById("wishlist-items");
  const cartContainer = document.getElementById("cart-items");
  const wishlistMarkup = wishlistItems.length
    ? wishlistItems.map((item) => renderCommerceItem(item, "wishlist")).join("")
    : '<p class="commerce-empty">Your wishlist is empty. Save a product to keep it close.</p>';
  const cartMarkup = cartItems.length
    ? cartItems.map((item) => renderCommerceItem(item, "cart")).join("")
    : '<p class="commerce-empty">Your cart is empty.</p>';

  wishlistContainer.innerHTML = wishlistMarkup;
  cartContainer.innerHTML = cartMarkup;
  document.getElementById("cart-summary").hidden = commerceView !== "cart";
  document.getElementById("commerce-title").textContent =
    commerceView === "wishlist" ? "Wishlist" : "Shopping cart";
  document.querySelectorAll("[data-commerce-view]").forEach((button) => {
    const active = button.dataset.commerceView === commerceView;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  wishlistContainer.hidden = commerceView !== "wishlist";
  cartContainer.hidden = commerceView !== "cart";
  document.querySelectorAll(".wishlist-toggle").forEach((button) => {
    const saved = wishlistItems.some((item) => item.id === button.dataset.id);
    button.classList.toggle("saved", saved);
    button.setAttribute("aria-pressed", String(saved));
    button.innerHTML = `<i class="${saved ? "fas" : "far"} fa-heart"></i>`;
  });
  updateCommerceCounts();
}

function renderCommerceItem(item, list) {
  const unavailable = item.available === false;
  const name = escapeCommerceText(item.name);
  const image = escapeCommerceText(item.imageUrl);
  const availability = unavailable
    ? '<span class="commerce-availability unavailable">Currently unavailable</span>'
    : '<span class="commerce-availability">Available</span>';
  const controls =
    list === "wishlist"
      ? `<button type="button" class="commerce-action" data-commerce-action="add-to-cart" data-id="${escapeCommerceText(item.id)}" ${unavailable ? "disabled" : ""}>Add to cart</button>
         <button type="button" class="commerce-remove" data-commerce-action="remove-wishlist" data-id="${escapeCommerceText(item.id)}" aria-label="Remove ${name} from wishlist"><i class="fas fa-trash"></i></button>`
      : `<div class="commerce-quantity" aria-label="Quantity">
           <button type="button" data-commerce-action="decrease" data-id="${escapeCommerceText(item.id)}" aria-label="Decrease quantity">−</button>
           <span>${Math.max(1, Number(item.quantity) || 1)}</span>
           <button type="button" data-commerce-action="increase" data-id="${escapeCommerceText(item.id)}" aria-label="Increase quantity" ${unavailable ? "disabled" : ""}>+</button>
         </div>
         <button type="button" class="commerce-remove" data-commerce-action="remove-cart" data-id="${escapeCommerceText(item.id)}" aria-label="Remove ${name} from cart"><i class="fas fa-trash"></i></button>`;

  return `<article class="commerce-row${unavailable ? " is-unavailable" : ""}">
    <img src="${image}" alt="${name}" loading="lazy" onerror="this.onerror=null;this.src='https://placehold.co/120x120?text=Product'">
    <div class="commerce-row-info">
      <h3>${name}</h3>
      <strong>${formatUsd(Number(item.priceUsd) || 0)}</strong>
      ${availability}
      ${list === "cart" && unavailable ? "<small>Not included in total</small>" : ""}
      <div class="commerce-row-actions">${controls}</div>
    </div>
  </article>`;
}

async function refreshCommerceAvailability() {
  const status = document.getElementById("commerce-status");
  status.textContent = "Checking current availability…";
  try {
    let nextUrl = `${API_BASE}/products/`;
    let pages = 0;
    const currentCatalog = new Map();
    while (nextUrl && pages < 30) {
      const response = await fetch(nextUrl);
      if (!response.ok)
        throw new Error("Could not refresh the product catalog");
      const payload = await response.json();
      const pageData = payload.data || payload;
      for (const product of pageData.results || []) {
        currentCatalog.set(String(product.id), rememberProduct(product));
      }
      nextUrl = pageData.next || null;
      pages++;
    }

    const updateSavedItem = (item) => {
      if (item.source === "flash" || item.id.startsWith("fs-")) {
        const current = productCatalog.get(item.id);
        return current ? { ...item, ...current } : item;
      }
      const current = currentCatalog.get(item.id);
      return current
        ? { ...item, ...current, available: true }
        : { ...item, available: false };
    };
    wishlistItems = wishlistItems.map(updateSavedItem);
    cartItems = cartItems.map(updateSavedItem);
    saveCommerceStorage();
    status.textContent = "Availability and prices are up to date.";
  } catch (error) {
    status.textContent =
      "Could not refresh availability. Showing your saved details.";
    console.error("Could not refresh cart and wishlist availability:", error);
  }
  renderCommerceItems();
}

async function openCommerce(view) {
  commerceView = view;
  const backdrop = document.getElementById("commerce-backdrop");
  backdrop.hidden = false;
  document.body.classList.add("commerce-open");
  renderCommerceItems();
  document.getElementById("commerce-close").focus();
  try {
    if (commerceInitializationPromise) await commerceInitializationPromise;
    await flushCommerceState();
    if (localStorage.getItem("greenishmart_token")) {
      await loadAccountCommerceState();
    }
    await refreshCommerceAvailability();
  } catch (error) {
    console.error("Could not refresh account shopping state:", error);
  }
}

function toggleWishlist(productId) {
  const id = String(productId);
  const savedIndex = wishlistItems.findIndex((item) => item.id === id);
  if (savedIndex >= 0) {
    wishlistItems.splice(savedIndex, 1);
  } else {
    const product = productCatalog.get(id);
    if (!product) return;
    wishlistItems.push({ ...product });
  }
  saveCommerceStorage();
  renderCommerceItems();
}

function addProductToCart(productId) {
  const id = String(productId);
  const product = productCatalog.get(id);
  if (!product || product.available === false) return;
  const existing = cartItems.find((item) => item.id === id);
  if (existing) {
    existing.quantity = Math.max(1, Number(existing.quantity) || 1) + 1;
    existing.priceUsd = product.priceUsd;
  } else {
    cartItems.push({ ...product, quantity: 1 });
  }
  saveCommerceStorage();
  renderCommerceItems();
}

// Debug helper
function logDebug(message, type = "info") {
  const timestamp = new Date().toLocaleTimeString();
  const style =
    type === "error"
      ? "color: #ff4757; font-weight: bold;"
      : type === "success"
        ? "color: #2ed573; font-weight: bold;"
        : "color: #1e90ff;";
  console.log(`%c[DEBUG ${timestamp}] ${message}`, style);
}

// Helper to generate stars HTML
function generateStars(rating) {
  const fullStars = Math.floor(rating);
  const hasHalfStar = rating % 1 >= 0.5;
  let html = "";

  for (let i = 1; i <= 5; i++) {
    if (i <= fullStars) {
      html += `<i class="fas fa-star" data-value="${i}"></i>`;
    } else if (i === fullStars + 1 && hasHalfStar) {
      html += `<i class="fas fa-star-half-alt" data-value="${i}"></i>`;
    } else {
      html += `<i class="far fa-star" data-value="${i}"></i>`;
    }
  }
  return html;
}

// Newsletter handler
async function handleNewsletter(event) {
  event.preventDefault();
  const emailInput = document.getElementById("newsletterEmail");
  const button = event.target.querySelector("button");
  const originalText = button.textContent;
  const email = emailInput.value;

  if (!email) return;

  button.textContent = "Subscribing...";
  button.disabled = true;

  try {
    const response = await fetch(`${API_BASE}/newsletter/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    });

    const data = await response.json();

    if (data.ok) {
      button.textContent = "Subscribed!";
      button.style.backgroundColor = "var(--success)";
      emailInput.value = "";
      setTimeout(() => {
        button.textContent = originalText;
        button.disabled = false;
        button.style.backgroundColor = "";
      }, 3000);
    } else {
      alert(data.message || "Subscription failed. Please try again.");
      button.textContent = originalText;
      button.disabled = false;
    }
  } catch (error) {
    console.error("Newsletter error:", error);
    alert("Could not connect to server. Please ensure backend is running.");
    button.textContent = originalText;
    button.disabled = false;
  }
}

// Rating handler
async function rateProduct(productId, rating) {
  if (localStorage.getItem("greenishmart_logged_in") !== "true") {
    alert("Please log in to rate products!");
    window.location.href = "login.html";
    return;
  }

  const token = localStorage.getItem("greenishmart_token");

  try {
    const response = await fetch(`${API_BASE}/products/${productId}/rate/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ rating }),
    });

    const data = await response.json();

    if (data.ok) {
      // Update the UI for this specific product card
      const productCard = document.querySelector(
        `.product-card[data-id="${productId}"]`,
      );
      if (productCard) {
        const ratingContainer = productCard.querySelector(".product-rating");
        const starsDiv = ratingContainer.querySelector(".stars-interactive");
        const countSpan = ratingContainer.querySelector("span");

        starsDiv.innerHTML = generateStars(data.data.averageRating);
        countSpan.textContent = `(${data.data.reviewCount})`;

        // Visual feedback
        ratingContainer.style.transform = "scale(1.1)";
        setTimeout(() => {
          ratingContainer.style.transform = "scale(1)";
        }, 200);
      }
    } else {
      alert(data.message || "Failed to submit rating");
    }
  } catch (error) {
    console.error("Rating error:", error);
  }
}

function resolveProductImage(product) {
  const candidates = [
    product?.imageUrl,
    product?.image,
    product?.image_url,
    product?.imageURL,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "string" || !candidate.trim())
      continue;

    const trimmed = candidate.trim();
    if (/demo_product_\d+\.png(?:\?|$)/i.test(trimmed)) break;
    return new URL(trimmed, `${API_ORIGIN}/`).href;
  }

  const category = (product?.category || "general").toLowerCase();
  const matchedCategory = Object.keys(PRODUCT_CATEGORY_IMAGES).find((key) =>
    category.includes(key),
  );
  return matchedCategory
    ? PRODUCT_CATEGORY_IMAGES[matchedCategory]
    : "https://placehold.co/800x800?text=GreenishMart";
}

// Product Display
async function loadProducts(params = {}) {
  const grid = document.getElementById("user-products-grid");
  const feedback = document.getElementById("search-feedback");
  if (!grid) return;

  // Show loading state
  grid.innerHTML = `
        <div class="loading-spinner" style="text-align: center; grid-column: 1/-1; padding: 40px;">
            <i class="fas fa-spinner fa-spin" style="font-size: 30px; color: var(--primary);"></i>
            <p>Scanning GreenishMart...</p>
        </div>
    `;

  try {
    const queryParams = new URLSearchParams(params).toString();
    const url = `${API_BASE}/products/${queryParams ? "?" + queryParams : ""}`;

    const response = await fetch(url);
    const data = await response.json();

    // New standardized response format: { ok: true, data: { results: [...] } }
    const products = data.ok && data.data ? data.data.results : [];

    if (products && products.length > 0) {
      // Show result status near search bar
      if (feedback && params.search) {
        feedback.innerHTML = `<i class="fas fa-check-circle" style="color: var(--primary);"></i> Found <strong>${products.length}</strong> items for "<strong>${params.search}</strong>"`;
        feedback.style.display = "flex";
        feedback.style.borderColor = "var(--primary)";
      } else if (feedback) {
        feedback.style.display = "none";
      }

      grid.innerHTML = products
        .map((product) => {
          rememberProduct(product);
          const imageUrl = resolveProductImage(product);

          return `
                <div class="product-card" data-id="${product.id}">
                    <div class="product-badges">
                        <span class="badge badge-hot">New</span>
                    </div>
                    <div class="product-image">
                        <img src="${imageUrl}" alt="${
                          product.name
                        }" onerror="this.src='https://placehold.co/400?text=Image+Not+Found'">
                        <div class="product-actions">
                          <button class="action-btn wishlist-toggle" type="button" data-id="${product.id}" title="Save to wishlist" aria-label="Save ${product.name} to wishlist" aria-pressed="false">
                            <i class="far fa-heart"></i>
                          </button>
                          <button class="action-btn like-btn" data-id="${
                            product.id
                          }" title="Like">
                                <i class="far fa-heart"></i> <span class="like-count">${
                                  product.likes || 0
                                }</span>
                            </button>
                            <button class="action-btn" title="Quick View"><i class="far fa-eye"></i></button>
                            <button class="action-btn" title="Compare"><i class="fas fa-sync-alt"></i></button>
                        </div>
                    </div>
                    <div class="product-info">
                        <div class="product-category">${
                          product.category || "General"
                        }</div>
                        <h3 class="product-title"><a href="#">${
                          product.name
                        }</a></h3>
                        <div class="product-rating" data-id="${product.id}">
                            <div class="stars-interactive" title="Rate this product">
                                ${generateStars(product.averageRating || 0)}
                            </div>
                            <span>(${product.reviewCount || 0})</span>
                        </div>
                        <div class="product-price" style="display: flex; flex-direction: column; gap: 4px;">
                            <span class="current-price" style="font-size: 1.1rem; color: var(--primary-dark); font-weight: 700;">$${parseFloat(
                              product.price_usd,
                            ).toLocaleString()}</span>
                            <span class="naira-price" style="font-size: 0.9rem; color: var(--gray); font-weight: 500;">₦${parseFloat(
                              product.price_ngn,
                            ).toLocaleString()}</span>
                        </div>
                        <div class="product-location" style="font-size: 12px; color: #666; margin-top: 5px;">
                            <i class="fas fa-map-marker-alt"></i> ${
                              product.location
                            }
                        </div>
                        <button class="add-to-cart">Add to Cart</button>
                    </div>
                </div>
            `;
        })
        .join("");
      renderCommerceItems();

      // Automatically move to the searched thing
      if (params.search || params.category) {
        grid.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    } else {
      // Show NO RESULT status ONLY in the feedback bar near search input
      if (feedback && params.search) {
        feedback.innerHTML = `<i class="fas fa-exclamation-circle" style="color: var(--secondary);"></i> No results found for "<strong>${params.search}</strong>". Showing all listings.`;
        feedback.style.display = "flex";
        feedback.style.borderColor = "var(--secondary)";

        // If search failed, reload all products so the section isn't empty
        setTimeout(() => loadProducts(), 2000);
      } else {
        grid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--gray);">No products available at the moment.</div>`;
      }
    }
  } catch (error) {
    console.error("Failed to load products:", error);
    grid.innerHTML = `<div style="color: red; grid-column: 1/-1; text-align: center;">Failed to load products. Server might be offline.</div>`;
  }
}

// Search functionality with "Good Reflexes" (Debounced)
function initSearch() {
  const searchInput = document.querySelector(".search-container input");
  const searchBtn = document.querySelector(".search-btn");
  const categorySelect = document.getElementById("search-cat");
  let debounceTimer;

  if (searchInput) {
    const performSearch = async () => {
      const query = searchInput.value.trim();
      const category = categorySelect ? categorySelect.value : "all";

      const params = {};
      if (query) params.search = query;
      if (category !== "all") params.category = category;

      logDebug(`Searching for: "${query}" in category: ${category}`);

      // Visual feedback on button if it exists
      const originalBtnContent = searchBtn ? searchBtn.innerHTML : "";
      if (searchBtn) {
        searchBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        searchBtn.disabled = true;
      }

      try {
        await loadProducts(params);
      } finally {
        if (searchBtn) {
          searchBtn.innerHTML = originalBtnContent;
          searchBtn.disabled = false;
        }
      }
    };

    // Click search button
    if (searchBtn) {
      searchBtn.addEventListener("click", (e) => {
        e.preventDefault();
        logDebug("Search button clicked");
        performSearch();
      });
    }

    // Press Enter
    searchInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        performSearch();
      }
    });

    // Live Search (Debounced)
    searchInput.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        performSearch();
      }, 500);
    });

    // Category dropdown change
    if (categorySelect) {
      categorySelect.addEventListener("change", performSearch);
    }
  }

  // Category Quick Links (Sidebar & Nav)
  document
    .querySelectorAll(".sidebar-list a, .categories-dropdown a, .category-card")
    .forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        const category = (
          link.querySelector("h3") ||
          link.querySelector("span") ||
          link
        ).textContent.trim();
        logDebug(`Filtering category from link: ${category}`);

        if (categorySelect) {
          const options = Array.from(categorySelect.options);
          const matchingOption = options.find((opt) =>
            opt.text.toLowerCase().includes(category.toLowerCase()),
          );
          if (matchingOption) categorySelect.value = matchingOption.value;
        }

        loadProducts({ category: category });
        const target = document.getElementById("user-products-grid");
        if (target) target.scrollIntoView({ behavior: "smooth" });
      });
    });

  // Trending Search Hints
  document.querySelectorAll(".search-hints a").forEach((tag) => {
    tag.addEventListener("click", (e) => {
      e.preventDefault();
      const query = tag.textContent.trim();
      if (searchInput) {
        searchInput.value = query;
        logDebug(`Trending tag clicked: ${query}`);
        loadProducts({ search: query });

        const target = document.getElementById("user-products-grid");
        if (target) target.scrollIntoView({ behavior: "smooth" });
      }
    });
  });
}

// Auth UI Update
function updateAuthUI() {
  const userStr = localStorage.getItem("greenishmart_user");
  const isLoggedIn = localStorage.getItem("greenishmart_logged_in") === "true";

  if (isLoggedIn && userStr) {
    try {
      const user = JSON.parse(userStr);
      const authText = document.querySelector(
        ".user-actions .action-item .action-text",
      );
      if (authText) {
        authText.querySelector("span").textContent = `Hello, ${
          user.firstName || "User"
        }`;
        authText.querySelector("strong").textContent = "Logout";

        // Change link to logout or profile
        const authLink = document.querySelector(".user-actions .action-item");
        authLink.href = "#";
        authLink.addEventListener("click", (e) => {
          e.preventDefault();
          logout();
        });
      }
    } catch (e) {
      console.error("Error parsing user data:", e);
    }
  }
}

function logout() {
  if (localStorage.getItem(COMMERCE_OWNER_STORAGE_KEY)) {
    localStorage.removeItem(WISHLIST_STORAGE_KEY);
    localStorage.removeItem(CART_STORAGE_KEY);
    localStorage.removeItem(COMMERCE_OWNER_STORAGE_KEY);
    wishlistItems = [];
    cartItems = [];
  }
  localStorage.removeItem("greenishmart_user");
  localStorage.removeItem("greenishmart_token");
  localStorage.removeItem("greenishmart_logged_in");
  window.location.reload();
}

// Slider functionality
document.addEventListener("DOMContentLoaded", function () {
  if (
    new URLSearchParams(window.location.search).get("reset-session") === "1"
  ) {
    if (localStorage.getItem(COMMERCE_OWNER_STORAGE_KEY)) {
      localStorage.removeItem(WISHLIST_STORAGE_KEY);
      localStorage.removeItem(CART_STORAGE_KEY);
      localStorage.removeItem(COMMERCE_OWNER_STORAGE_KEY);
      wishlistItems = [];
      cartItems = [];
    }
    localStorage.removeItem("greenishmart_user");
    localStorage.removeItem("greenishmart_token");
    localStorage.removeItem("greenishmart_logged_in");
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("reset-session");
    window.history.replaceState(null, "", cleanUrl);
  }

  const accountKey = currentCommerceAccountKey();
  const previousOwner = localStorage.getItem(COMMERCE_OWNER_STORAGE_KEY);
  if (
    previousOwner &&
    accountKey &&
    previousOwner.toLowerCase() !== accountKey
  ) {
    wishlistItems = [];
    cartItems = [];
    saveCommerceStorage(false);
  }
  commerceInitializationPromise = initializeAccountCommerce();

  loadProducts();
  renderFlashSales();
  initSearch();
  updateAuthUI();

  // Initialize slider
  // Initialize slider
  const slides = document.querySelectorAll(".slide");
  const dots = document.querySelectorAll(".dot");
  const prevBtn = document.querySelector(".slider-prev");
  const nextBtn = document.querySelector(".slider-next");
  let currentSlide = 0;

  // Show slide function
  function showSlide(index) {
    // Hide all slides
    slides.forEach((slide) => {
      slide.classList.remove("active");
    });

    // Remove active class from all dots
    dots.forEach((dot) => {
      dot.classList.remove("active");
    });

    // Show current slide
    slides[index].classList.add("active");
    dots[index].classList.add("active");
    currentSlide = index;
  }

  // Next slide
  function nextSlide() {
    let nextIndex = currentSlide + 1;
    if (nextIndex >= slides.length) {
      nextIndex = 0;
    }
    showSlide(nextIndex);
  }

  // Previous slide
  function prevSlide() {
    let prevIndex = currentSlide - 1;
    if (prevIndex < 0) {
      prevIndex = slides.length - 1;
    }
    showSlide(prevIndex);
  }

  // Event listeners for buttons
  if (nextBtn) {
    nextBtn.addEventListener("click", nextSlide);
  }

  if (prevBtn) {
    prevBtn.addEventListener("click", prevSlide);
  }

  // Event listeners for dots
  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      showSlide(index);
    });
  });

  // Auto slide every 5 seconds
  let slideInterval = setInterval(nextSlide, 5000);

  // Pause auto-slide when hovering over slider
  const sliderContainer = document.querySelector(".slider-container");
  if (sliderContainer) {
    sliderContainer.addEventListener("mouseenter", () => {
      clearInterval(slideInterval);
    });

    sliderContainer.addEventListener("mouseleave", () => {
      slideInterval = setInterval(nextSlide, 5000);
    });
  }

  // Flash sales countdown timer
  function updateFlashSalesTimer() {
    const hoursElement = document.querySelector(".hours");
    const minutesElement = document.querySelector(".minutes");
    const secondsElement = document.querySelector(".seconds");

    if (!hoursElement || !minutesElement || !secondsElement) return;

    let hours = parseInt(hoursElement.textContent);
    let minutes = parseInt(minutesElement.textContent);
    let seconds = parseInt(secondsElement.textContent);

    seconds--;

    if (seconds < 0) {
      seconds = 59;
      minutes--;

      if (minutes < 0) {
        minutes = 59;
        hours--;

        if (hours < 0) {
          hours = 0;
          minutes = 0;
          seconds = 0;
        }
      }
    }

    hoursElement.textContent = hours.toString().padStart(2, "0");
    minutesElement.textContent = minutes.toString().padStart(2, "0");
    secondsElement.textContent = seconds.toString().padStart(2, "0");
  }

  // Update flash sales timer every second
  setInterval(updateFlashSalesTimer, 1000);

  // Daily deals countdown timer
  function updateDailyDealsTimer() {
    const timerValues = document.querySelectorAll(".timer-value");
    if (timerValues.length !== 3) return;

    let hours = parseInt(timerValues[0].textContent);
    let minutes = parseInt(timerValues[1].textContent);
    let seconds = parseInt(timerValues[2].textContent);

    seconds--;

    if (seconds < 0) {
      seconds = 59;
      minutes--;

      if (minutes < 0) {
        minutes = 59;
        hours--;

        if (hours < 0) {
          hours = 0;
          minutes = 0;
          seconds = 0;
        }
      }
    }

    timerValues[0].textContent = hours.toString().padStart(2, "0");
    timerValues[1].textContent = minutes.toString().padStart(2, "0");
    timerValues[2].textContent = seconds.toString().padStart(2, "0");
  }

  // Expose functions to window for attribute-based event handlers
  window.loadProducts = loadProducts;
  window.initSearch = initSearch;
  window.rateProduct = rateProduct;

  // Update daily deals timer every second
  setInterval(updateDailyDealsTimer, 1000);

  const wishlistTrigger = document.getElementById("wishlist-trigger");
  const cartTrigger = document.getElementById("cart-trigger");
  const commerceBackdrop = document.getElementById("commerce-backdrop");
  const commerceClose = document.getElementById("commerce-close");

  wishlistTrigger.addEventListener("click", (event) => {
    event.preventDefault();
    openCommerce("wishlist");
  });
  cartTrigger.addEventListener("click", (event) => {
    event.preventDefault();
    openCommerce("cart");
  });
  commerceClose.addEventListener("click", () => {
    commerceBackdrop.hidden = true;
    document.body.classList.remove("commerce-open");
  });
  commerceBackdrop.addEventListener("click", (event) => {
    if (event.target === commerceBackdrop) commerceClose.click();
  });
  document.querySelectorAll("[data-commerce-view]").forEach((button) => {
    button.addEventListener("click", () => {
      commerceView = button.dataset.commerceView;
      renderCommerceItems();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !commerceBackdrop.hidden)
      commerceClose.click();
  });
  renderCommerceItems();

  // Cart and wishlist actions are delegated because product cards render dynamically.
  document.body.addEventListener("click", async function (e) {
    const wishlistButton = e.target.closest(".wishlist-toggle");
    if (wishlistButton) {
      e.preventDefault();
      toggleWishlist(wishlistButton.dataset.id);
      return;
    }

    const commerceAction = e.target.closest("[data-commerce-action]");
    if (commerceAction) {
      e.preventDefault();
      const { commerceAction: action, id } = commerceAction.dataset;
      if (action === "remove-wishlist") {
        wishlistItems = wishlistItems.filter((item) => item.id !== id);
      } else if (action === "add-to-cart") {
        addProductToCart(id);
        commerceView = "cart";
      } else if (action === "remove-cart") {
        cartItems = cartItems.filter((item) => item.id !== id);
      } else {
        const item = cartItems.find((cartItem) => cartItem.id === id);
        if (item && action === "increase" && item.available !== false) {
          item.quantity = (Number(item.quantity) || 1) + 1;
        } else if (item && action === "decrease") {
          item.quantity = Math.max(1, (Number(item.quantity) || 1) - 1);
        }
      }
      saveCommerceStorage();
      renderCommerceItems();
      return;
    }

    // Handle Like Button
    const likeBtn = e.target.closest(".like-btn");
    if (likeBtn) {
      e.preventDefault();
      const productId = likeBtn.getAttribute("data-id");
      const countSpan = likeBtn.querySelector(".like-count");
      const heartIcon = likeBtn.querySelector("i");

      try {
        const response = await fetch(
          `${API_BASE}/products/${productId}/like/`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
          },
        );
        const data = await response.json();
        if (data.ok) {
          countSpan.textContent = data.data.likes;
          heartIcon.classList.remove("far");
          heartIcon.classList.add("fas");
          heartIcon.style.color = "#e74c3c";

          // Small animation
          likeBtn.style.transform = "scale(1.2)";
          setTimeout(() => {
            likeBtn.style.transform = "scale(1)";
          }, 200);
        }
      } catch (error) {
        console.error("Like error:", error);
      }
      return;
    }

    // Handle Star Rating Click
    const star = e.target.closest(".stars-interactive i");
    if (star) {
      e.preventDefault();
      const ratingContainer = star.closest(".product-rating");
      const productId = ratingContainer.getAttribute("data-id");
      const ratingValue = star.getAttribute("data-value");

      if (productId && ratingValue) {
        rateProduct(productId, ratingValue);
      }
      return;
    }

    const addToCartBtn = e.target.closest(".add-to-cart");
    if (addToCartBtn) {
      e.preventDefault();
      const button = addToCartBtn;

      const productCard = button.closest(".product-card");
      if (!productCard) return;
      addProductToCart(productCard.dataset.id);

      // Show success message
      const originalText = button.innerHTML;
      button.innerHTML = '<i class="fas fa-check"></i> Added!';
      button.style.backgroundColor = "var(--success)";

      // Reset button after 2 seconds
      setTimeout(() => {
        button.innerHTML = originalText;
        button.style.backgroundColor = "";
      }, 2000);

      // Animation effect
      productCard.style.transform = "scale(1.03)";
      setTimeout(() => {
        productCard.style.transform = "";
      }, 250);
    }
  });

  // Mobile menu toggle for smaller screens
  const categoriesBtn = document.querySelector(".categories-btn");
  const categoriesDropdown = document.querySelector(".categories-dropdown");

  if (window.innerWidth <= 768 && categoriesBtn && categoriesDropdown) {
    categoriesBtn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      categoriesDropdown.style.display =
        categoriesDropdown.style.display === "flex" ? "none" : "flex";
    });

    // Close dropdown when clicking outside
    document.addEventListener("click", function (e) {
      if (
        !categoriesBtn.contains(e.target) &&
        !categoriesDropdown.contains(e.target)
      ) {
        categoriesDropdown.style.display = "none";
      }
    });
  }

  // Flash sales 100-products catalog and interactive renderer
  function renderFlashSales() {
    const grid = document.getElementById("flash-sales-grid");
    if (!grid) return;

    const flashProducts = [
      // --- Phones & Tablets (15 items) ---
      {
        id: "fs-1",
        category: "phones",
        name: "Apple iPhone 15 Pro Max 256GB",
        description: '6.7" Super Retina XDR, A17 Pro chip, Titanium build',
        price: 999.99,
        oldPrice: 1199.99,
        badge: "-17%",
        sold: 214,
        stockTotal: 250,
        rating: 4.9,
        ratingCount: 684,
        image:
          "https://images.unsplash.com/photo-1695048133142-1a20484d2569?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-2",
        category: "phones",
        name: "Samsung Galaxy S24 Ultra 512GB",
        description: '6.8" Dynamic AMOLED 2X, S-Pen, Galaxy AI, 200MP',
        price: 1049.99,
        oldPrice: 1399.99,
        badge: "-25%",
        sold: 178,
        stockTotal: 220,
        rating: 4.8,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-3",
        category: "phones",
        name: "Google Pixel 8 Pro 128GB",
        description: '6.7" Super Actua OLED 120Hz, Google Tensor G3',
        price: 699.99,
        oldPrice: 999.99,
        badge: "-30%",
        sold: 142,
        stockTotal: 180,
        rating: 4.7,
        ratingCount: 388,
        image:
          "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-4",
        category: "phones",
        name: 'Apple iPad Pro 12.9" M2 256GB',
        description: "Liquid Retina XDR, ProMotion, Apple M2 chip, Wi-Fi",
        price: 899.99,
        oldPrice: 1099.99,
        badge: "-18%",
        sold: 95,
        stockTotal: 120,
        rating: 4.9,
        ratingCount: 412,
        image:
          "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-5",
        category: "phones",
        name: "Samsung Galaxy Tab S9 Ultra",
        description: '14.6" Dynamic AMOLED, 256GB, Snapdragon 8 Gen 2',
        price: 799.99,
        oldPrice: 1199.99,
        badge: "-33%",
        sold: 84,
        stockTotal: 110,
        rating: 4.7,
        ratingCount: 260,
        image:
          "https://images.unsplash.com/photo-1561154464-82e9adf32764?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-6",
        category: "phones",
        name: "OnePlus 12 512GB Emerald Green",
        description: '6.82" 2K 120Hz, 16GB RAM, Snapdragon 8 Gen 3',
        price: 649.99,
        oldPrice: 899.99,
        badge: "-28%",
        sold: 118,
        stockTotal: 150,
        rating: 4.6,
        ratingCount: 295,
        image:
          "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-7",
        category: "phones",
        name: 'Apple iPad Air 10.9" M1 64GB',
        description: "All-screen Liquid Retina, Touch ID, Apple M1 power",
        price: 449.99,
        oldPrice: 599.99,
        badge: "-25%",
        sold: 165,
        stockTotal: 200,
        rating: 4.8,
        ratingCount: 480,
        image:
          "https://images.unsplash.com/photo-1585790050230-5dd28404ccb9?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-8",
        category: "phones",
        name: "Xiaomi 14 Ultra Photography Kit",
        description: "Leica Quad Camera, 1-inch sensor, 512GB storage",
        price: 849.99,
        oldPrice: 1099.99,
        badge: "-23%",
        sold: 72,
        stockTotal: 90,
        rating: 4.7,
        ratingCount: 198,
        image:
          "https://images.unsplash.com/photo-1567581935884-3349723552ca?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-9",
        category: "phones",
        name: "Samsung Galaxy Z Fold 5 512GB",
        description: '7.6" Foldable AMOLED, Multi-window, Phantom Black',
        price: 1299.99,
        oldPrice: 1799.99,
        badge: "-28%",
        sold: 63,
        stockTotal: 80,
        rating: 4.6,
        ratingCount: 215,
        image:
          "https://images.unsplash.com/photo-1580910051074-3eb694886505?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-10",
        category: "phones",
        name: "Apple iPhone 14 128GB Midnight",
        description: '6.1" Super Retina, Cinematic mode 4K, A15 Bionic',
        price: 579.99,
        oldPrice: 699.99,
        badge: "-17%",
        sold: 230,
        stockTotal: 260,
        rating: 4.7,
        ratingCount: 710,
        image:
          "https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-11",
        category: "phones",
        name: "Google Pixel 7a 128GB Charcoal",
        description: '6.1" OLED 90Hz, Google Tensor G2, 64MP Camera',
        price: 349.99,
        oldPrice: 499.99,
        badge: "-30%",
        sold: 188,
        stockTotal: 210,
        rating: 4.5,
        ratingCount: 390,
        image:
          "https://images.unsplash.com/photo-1574944985070-8f3ebc6b79d2?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-12",
        category: "phones",
        name: "Samsung Galaxy Z Flip 5 256GB",
        description: '3.4" Flex Window, compact foldable design, Mint',
        price: 699.99,
        oldPrice: 999.99,
        badge: "-30%",
        sold: 140,
        stockTotal: 170,
        rating: 4.6,
        ratingCount: 340,
        image:
          "https://images.unsplash.com/photo-1575695342320-d2d2d2f9b73f?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-13",
        category: "phones",
        name: "Apple iPad 10th Gen 64GB Silver",
        description: '10.9" Liquid Retina, A14 Bionic, USB-C charging',
        price: 329.99,
        oldPrice: 449.99,
        badge: "-27%",
        sold: 210,
        stockTotal: 240,
        rating: 4.8,
        ratingCount: 560,
        image:
          "https://images.unsplash.com/photo-1561154464-82e9adf32764?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-14",
        category: "phones",
        name: "Motorola Razr+ 2024 Foldable",
        description: "Full OLED Cover Screen 165Hz, Snapdragon 8+ Gen 1",
        price: 599.99,
        oldPrice: 899.99,
        badge: "-33%",
        sold: 92,
        stockTotal: 120,
        rating: 4.5,
        ratingCount: 180,
        image:
          "https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-15",
        category: "phones",
        name: "Lenovo Tab P12 Pro with Pen",
        description: '12.6" AMOLED 120Hz, Quad JBL speakers, 2K display',
        price: 399.99,
        oldPrice: 599.99,
        badge: "-33%",
        sold: 86,
        stockTotal: 110,
        rating: 4.4,
        ratingCount: 165,
        image:
          "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=500&q=80",
      },

      // --- Laptops & Computing (15 items) ---
      {
        id: "fs-16",
        category: "computing",
        name: 'Apple MacBook Pro 16" M3 Pro',
        description: "18GB Unified RAM, 512GB SSD, Space Black finish",
        price: 2099.99,
        oldPrice: 2499.99,
        badge: "-16%",
        sold: 58,
        stockTotal: 70,
        rating: 4.9,
        ratingCount: 320,
        image:
          "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-17",
        category: "computing",
        name: "Dell XPS 15 9530 Core i7",
        description: '15.6" 3.5K OLED, Intel i7-13700H, RTX 4060, 32GB',
        price: 1599.99,
        oldPrice: 2199.99,
        badge: "-27%",
        sold: 72,
        stockTotal: 90,
        rating: 4.7,
        ratingCount: 280,
        image:
          "https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-18",
        category: "computing",
        name: 'Apple MacBook Air 15" M2',
        description: '15.3" Liquid Retina, 8GB RAM, 256GB SSD, Midnight',
        price: 949.99,
        oldPrice: 1299.99,
        badge: "-27%",
        sold: 145,
        stockTotal: 175,
        rating: 4.8,
        ratingCount: 450,
        image:
          "https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-19",
        category: "computing",
        name: "Lenovo ThinkPad X1 Carbon Gen 11",
        description: '14" 2.8K OLED, Core i7-1365U, 16GB RAM, 1TB SSD',
        price: 1299.99,
        oldPrice: 1899.99,
        badge: "-32%",
        sold: 64,
        stockTotal: 85,
        rating: 4.8,
        ratingCount: 195,
        image:
          "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-20",
        category: "computing",
        name: "ASUS ROG Zephyrus G14 Gaming",
        description: '14" QHD 165Hz, Ryzen 9 7940HS, RTX 4070, 16GB',
        price: 1399.99,
        oldPrice: 1799.99,
        badge: "-22%",
        sold: 88,
        stockTotal: 100,
        rating: 4.8,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1603302576837-37561b2e2302?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-21",
        category: "computing",
        name: 'HP Spectre x360 2-in-1 14" OLED',
        description: "Intel Core Ultra 7, 2.8K Touch, 16GB, 1TB SSD",
        price: 1149.99,
        oldPrice: 1599.99,
        badge: "-28%",
        sold: 76,
        stockTotal: 95,
        rating: 4.6,
        ratingCount: 220,
        image:
          "https://images.unsplash.com/photo-1544731612-de292439cc67?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-22",
        category: "computing",
        name: 'LG gram 17" Ultra-Lightweight',
        description: "Intel Core i7, 16GB RAM, 1TB SSD, 80Wh huge battery",
        price: 1099.99,
        oldPrice: 1499.99,
        badge: "-27%",
        sold: 52,
        stockTotal: 70,
        rating: 4.6,
        ratingCount: 175,
        image:
          "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-23",
        category: "computing",
        name: "Razer Blade 15 Gaming Laptop",
        description: "QHD 240Hz, Core i7, RTX 3070 Ti, CNC aluminum body",
        price: 1699.99,
        oldPrice: 2299.99,
        badge: "-26%",
        sold: 44,
        stockTotal: 60,
        rating: 4.7,
        ratingCount: 190,
        image:
          "https://images.unsplash.com/photo-1525547719571-a2d4ac8945e2?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-24",
        category: "computing",
        name: "Acer Swift Go 14 OLED 2.8K",
        description: 'Intel Core Ultra 5, 14" 90Hz OLED, 16GB LPDDR5X',
        price: 649.99,
        oldPrice: 899.99,
        badge: "-28%",
        sold: 110,
        stockTotal: 140,
        rating: 4.5,
        ratingCount: 240,
        image:
          "https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-25",
        category: "computing",
        name: "Apple Mac Mini M2 Desktop",
        description: "8-Core CPU, 10-Core GPU, 8GB Unified, 256GB SSD",
        price: 479.99,
        oldPrice: 599.99,
        badge: "-20%",
        sold: 135,
        stockTotal: 160,
        rating: 4.9,
        ratingCount: 380,
        image:
          "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-26",
        category: "computing",
        name: 'Samsung 34" Odyssey G8 Curved OLED',
        description: "WQHD 175Hz 0.03ms Response, Neo Quantum Processor",
        price: 799.99,
        oldPrice: 1199.99,
        badge: "-33%",
        sold: 68,
        stockTotal: 85,
        rating: 4.8,
        ratingCount: 290,
        image:
          "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-27",
        category: "computing",
        name: "Logitech MX Master 3S Mouse",
        description: "8K DPI Any-Surface Tracking, Quiet Clicks, USB-C",
        price: 79.99,
        oldPrice: 99.99,
        badge: "-20%",
        sold: 340,
        stockTotal: 380,
        rating: 4.9,
        ratingCount: 890,
        image:
          "https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-28",
        category: "computing",
        name: "Keychron Q1 Pro Mechanical Keyboard",
        description: "Full CNC Aluminum, Wireless QMK/VIA, Hot-swappable",
        price: 149.99,
        oldPrice: 199.99,
        badge: "-25%",
        sold: 185,
        stockTotal: 220,
        rating: 4.8,
        ratingCount: 340,
        image:
          "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-29",
        category: "computing",
        name: 'Dell UltraSharp 27" 4K USB-C Hub',
        description: "IPS Black 2000:1 Contrast, 98% DCI-P3, 90W Power",
        price: 449.99,
        oldPrice: 629.99,
        badge: "-29%",
        sold: 92,
        stockTotal: 115,
        rating: 4.7,
        ratingCount: 245,
        image:
          "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-30",
        category: "computing",
        name: "SanDisk Extreme 2TB Portable SSD",
        description: "Up to 1050MB/s NVMe speed, IP55 Water & Dust Resistant",
        price: 129.99,
        oldPrice: 189.99,
        badge: "-32%",
        sold: 280,
        stockTotal: 320,
        rating: 4.8,
        ratingCount: 650,
        image:
          "https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=500&q=80",
      },

      // --- Audio & Sound (12 items) ---
      {
        id: "fs-31",
        category: "audio",
        name: "Sony WH-1000XM5 ANC Headphones",
        description: "Auto NC Optimizer, 30hr battery, 8 mics, LDAC Hi-Res",
        price: 298.0,
        oldPrice: 399.99,
        badge: "-25%",
        sold: 290,
        stockTotal: 330,
        rating: 4.8,
        ratingCount: 780,
        image:
          "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-32",
        category: "audio",
        name: "Bose QuietComfort Ultra Headphones",
        description:
          "CustomTune spatial audio, world-class active cancellation",
        price: 349.0,
        oldPrice: 429.0,
        badge: "-19%",
        sold: 180,
        stockTotal: 210,
        rating: 4.8,
        ratingCount: 430,
        image:
          "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-33",
        category: "audio",
        name: "Apple AirPods Pro (2nd Gen) USB-C",
        description: "Active Noise Cancellation, Adaptive Audio, MagSafe Case",
        price: 189.99,
        oldPrice: 249.0,
        badge: "-24%",
        sold: 420,
        stockTotal: 460,
        rating: 4.9,
        ratingCount: 1100,
        image:
          "https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-34",
        category: "audio",
        name: "Marshall Stanmore III Bluetooth Speaker",
        description: "Vintage retro styling, 80W room-filling spatial audio",
        price: 299.99,
        oldPrice: 379.99,
        badge: "-21%",
        sold: 115,
        stockTotal: 140,
        rating: 4.8,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-35",
        category: "audio",
        name: "JBL Flip 6 Waterproof Speaker",
        description: "IP67 waterproof & dustproof, 12hr playtime, PartyBoost",
        price: 89.99,
        oldPrice: 129.95,
        badge: "-31%",
        sold: 310,
        stockTotal: 350,
        rating: 4.7,
        ratingCount: 680,
        image:
          "https://images.unsplash.com/photo-1589003077984-894e133dabab?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-36",
        category: "audio",
        name: "Sennheiser Momentum 4 Wireless",
        description: "Massive 60-hour battery life, audiophile acoustics",
        price: 259.99,
        oldPrice: 379.95,
        badge: "-32%",
        sold: 145,
        stockTotal: 180,
        rating: 4.7,
        ratingCount: 360,
        image:
          "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-37",
        category: "audio",
        name: "Sony WF-1000XM5 True Wireless",
        description: "Integrated Processor V2, Dual Feedback Mics, LDAC",
        price: 229.99,
        oldPrice: 299.99,
        badge: "-23%",
        sold: 195,
        stockTotal: 230,
        rating: 4.6,
        ratingCount: 420,
        image:
          "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-38",
        category: "audio",
        name: "Bose SoundLink Flex Outdoor Speaker",
        description: "PositionIQ tech, waterproof silicone body, deep bass",
        price: 119.0,
        oldPrice: 149.0,
        badge: "-20%",
        sold: 230,
        stockTotal: 270,
        rating: 4.8,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-39",
        category: "audio",
        name: "Sonos Move 2 Smart Speaker",
        description: "Stereo sound, 24hr battery life, Wi-Fi & Bluetooth, IP56",
        price: 359.0,
        oldPrice: 449.0,
        badge: "-20%",
        sold: 88,
        stockTotal: 110,
        rating: 4.7,
        ratingCount: 210,
        image:
          "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-40",
        category: "audio",
        name: "Beats Studio Pro Wireless Over-Ear",
        description: "Lossless Audio via USB-C, Personalized Spatial Audio",
        price: 179.99,
        oldPrice: 349.99,
        badge: "-49%",
        sold: 275,
        stockTotal: 300,
        rating: 4.6,
        ratingCount: 640,
        image:
          "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-41",
        category: "audio",
        name: "Shure SM7B Vocal Studio Microphone",
        description: "Flat, wide-range frequency response, classic broadcast",
        price: 339.0,
        oldPrice: 399.0,
        badge: "-15%",
        sold: 110,
        stockTotal: 130,
        rating: 4.9,
        ratingCount: 490,
        image:
          "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-42",
        category: "audio",
        name: "Audio-Technica ATH-M50xBT2",
        description: "Proprietary 45mm drivers, 50h battery, studio fidelity",
        price: 159.0,
        oldPrice: 219.0,
        badge: "-27%",
        sold: 160,
        stockTotal: 190,
        rating: 4.8,
        ratingCount: 380,
        image:
          "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=500&q=80",
      },

      // --- Gaming & VR (10 items) ---
      {
        id: "fs-43",
        category: "gaming",
        name: "Sony PlayStation 5 Slim 1TB Console",
        description: "Ultra-fast SSD, Ray Tracing, 4K Gaming, DualSense",
        price: 449.99,
        oldPrice: 499.99,
        badge: "-10%",
        sold: 380,
        stockTotal: 400,
        rating: 4.9,
        ratingCount: 1250,
        image:
          "https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-44",
        category: "gaming",
        name: "Xbox Series X 1TB Console",
        description: "12 Teraflops processing power, true 4K gaming at 120FPS",
        price: 439.99,
        oldPrice: 499.99,
        badge: "-12%",
        sold: 290,
        stockTotal: 320,
        rating: 4.8,
        ratingCount: 890,
        image:
          "https://images.unsplash.com/photo-1621259182978-fbf93132d53d?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-45",
        category: "gaming",
        name: "Nintendo Switch OLED Model White",
        description: "7-inch vibrant OLED screen, 64GB storage, wired LAN dock",
        price: 299.99,
        oldPrice: 349.99,
        badge: "-14%",
        sold: 340,
        stockTotal: 370,
        rating: 4.9,
        ratingCount: 940,
        image:
          "https://images.unsplash.com/photo-1578301978693-85fa9c0320b9?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-46",
        category: "gaming",
        name: "Meta Quest 3 128GB VR Headset",
        description:
          "Breakthrough mixed reality, 4K+ Infinite display, XR2 Gen 2",
        price: 429.99,
        oldPrice: 499.99,
        badge: "-14%",
        sold: 175,
        stockTotal: 200,
        rating: 4.7,
        ratingCount: 460,
        image:
          "https://images.unsplash.com/photo-1622979135225-d2ba269bc1df?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-47",
        category: "gaming",
        name: "Valve Steam Deck OLED 512GB",
        description: "90Hz HDR OLED screen, custom AMD APU, 50Wh battery",
        price: 489.99,
        oldPrice: 549.99,
        badge: "-11%",
        sold: 195,
        stockTotal: 220,
        rating: 4.9,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-48",
        category: "gaming",
        name: "ASUS ROG Ally Z1 Extreme Handheld",
        description: "120Hz 1080p display, 16GB LPDDR5, 512GB NVMe SSD",
        price: 499.99,
        oldPrice: 699.99,
        badge: "-29%",
        sold: 130,
        stockTotal: 160,
        rating: 4.6,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-49",
        category: "gaming",
        name: "Razer BlackShark V2 Pro Wireless",
        description: "HyperClear Super Wideband Mic, TriForce Titanium 50mm",
        price: 149.99,
        oldPrice: 199.99,
        badge: "-25%",
        sold: 215,
        stockTotal: 250,
        rating: 4.7,
        ratingCount: 480,
        image:
          "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-50",
        category: "gaming",
        name: "Logitech G Pro X Superlight 2",
        description: "60g ultra-lightweight wireless, HERO 2 32K DPI sensor",
        price: 129.99,
        oldPrice: 159.99,
        badge: "-19%",
        sold: 280,
        stockTotal: 310,
        rating: 4.9,
        ratingCount: 620,
        image:
          "https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-51",
        category: "gaming",
        name: "Xbox Elite Wireless Controller Series 2",
        description: "Adjustable-tension thumbsticks, wrap-around rubber grip",
        price: 139.99,
        oldPrice: 179.99,
        badge: "-22%",
        sold: 190,
        stockTotal: 220,
        rating: 4.6,
        ratingCount: 410,
        image:
          "https://images.unsplash.com/photo-1600080972464-8e5f35f63d08?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-52",
        category: "gaming",
        name: "Secretlab TITAN Evo Gaming Chair",
        description:
          "Magnetic memory foam pillow, 4-way L-ADAPT lumbar support",
        price: 429.0,
        oldPrice: 549.0,
        badge: "-22%",
        sold: 105,
        stockTotal: 130,
        rating: 4.8,
        ratingCount: 350,
        image:
          "https://images.unsplash.com/photo-1598550476439-6847785fcea6?auto=format&fit=crop&w=500&q=80",
      },

      // --- Smartwatches & Wearables (10 items) ---
      {
        id: "fs-53",
        category: "wearables",
        name: "Apple Watch Ultra 2 Titanium 49mm",
        description: "3000 nits display, dual-frequency GPS, 36hr battery life",
        price: 699.99,
        oldPrice: 799.0,
        badge: "-12%",
        sold: 140,
        stockTotal: 160,
        rating: 4.9,
        ratingCount: 480,
        image:
          "https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-54",
        category: "wearables",
        name: "Samsung Galaxy Watch 6 Classic 47mm",
        description: "Rotating bezel, body composition BIA, sapphire crystal",
        price: 279.99,
        oldPrice: 399.99,
        badge: "-30%",
        sold: 210,
        stockTotal: 250,
        rating: 4.7,
        ratingCount: 510,
        image:
          "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-55",
        category: "wearables",
        name: "Garmin Fenix 7 Pro Solar GPS Watch",
        description: "Power Glass solar charging lens, built-in LED flashlight",
        price: 599.99,
        oldPrice: 799.99,
        badge: "-25%",
        sold: 88,
        stockTotal: 110,
        rating: 4.9,
        ratingCount: 340,
        image:
          "https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-56",
        category: "wearables",
        name: "Apple Watch Series 9 GPS 45mm",
        description: "S9 SiP chip, double tap gesture, brighter Always-On OLED",
        price: 329.0,
        oldPrice: 429.0,
        badge: "-23%",
        sold: 260,
        stockTotal: 300,
        rating: 4.8,
        ratingCount: 670,
        image:
          "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-57",
        category: "wearables",
        name: "Google Pixel Watch 2 Matte Black",
        description: "Multi-path heart rate, cEDA stress sensor, 24h battery",
        price: 269.99,
        oldPrice: 349.99,
        badge: "-23%",
        sold: 155,
        stockTotal: 190,
        rating: 4.5,
        ratingCount: 290,
        image:
          "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-58",
        category: "wearables",
        name: "Garmin Forerunner 265 Running Watch",
        description:
          "Vibrant AMOLED touchscreen, morning report, training readiness",
        price: 349.99,
        oldPrice: 449.99,
        badge: "-22%",
        sold: 120,
        stockTotal: 145,
        rating: 4.8,
        ratingCount: 275,
        image:
          "https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-59",
        category: "wearables",
        name: "Fitbit Charge 6 Fitness Tracker",
        description:
          "Built-in GPS, YouTube Music controls, ECG app, 7-day battery",
        price: 119.95,
        oldPrice: 159.95,
        badge: "-25%",
        sold: 290,
        stockTotal: 330,
        rating: 4.6,
        ratingCount: 560,
        image:
          "https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-60",
        category: "wearables",
        name: "Amazfit GTR 4 Smart Watch",
        description:
          "Dual-band circular GPS, 14-day battery life, 150+ sports modes",
        price: 149.99,
        oldPrice: 199.99,
        badge: "-25%",
        sold: 175,
        stockTotal: 210,
        rating: 4.6,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-61",
        category: "wearables",
        name: "WHOOP 4.0 Biometric Health Band",
        description:
          "Continuous strain, recovery and sleep tracking, waterproof",
        price: 199.0,
        oldPrice: 239.0,
        badge: "-17%",
        sold: 110,
        stockTotal: 135,
        rating: 4.7,
        ratingCount: 240,
        image:
          "https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-62",
        category: "wearables",
        name: "Oura Ring Gen 3 Horizon Smart Ring",
        description:
          "Sleep & recovery biometrics, lightweight titanium, water-resistant",
        price: 289.0,
        oldPrice: 349.0,
        badge: "-17%",
        sold: 95,
        stockTotal: 120,
        rating: 4.7,
        ratingCount: 210,
        image:
          "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=500&q=80",
      },

      // --- Cameras & Drones (8 items) ---
      {
        id: "fs-63",
        category: "cameras",
        name: "Sony Alpha 7 IV Full-Frame Camera",
        description:
          "33MP Exmor R sensor, 4K 60p 10-bit video, real-time eye AF",
        price: 2098.0,
        oldPrice: 2499.99,
        badge: "-16%",
        sold: 45,
        stockTotal: 55,
        rating: 4.9,
        ratingCount: 340,
        image:
          "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-64",
        category: "cameras",
        name: "Canon EOS R6 Mark II Mirrorless",
        description:
          "24.2MP CMOS, 40fps electronic shutter, 4K 60p 6K oversampled",
        price: 1999.0,
        oldPrice: 2499.0,
        badge: "-20%",
        sold: 38,
        stockTotal: 50,
        rating: 4.8,
        ratingCount: 290,
        image:
          "https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-65",
        category: "cameras",
        name: "DJI Mini 4 Pro Drone Fly More Combo",
        description:
          "Sub-249g folding drone, omnidirectional obstacle avoidance, 4K/60fps",
        price: 849.0,
        oldPrice: 1099.0,
        badge: "-23%",
        sold: 115,
        stockTotal: 130,
        rating: 4.9,
        ratingCount: 410,
        image:
          "https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-66",
        category: "cameras",
        name: "GoPro HERO 12 Black 5.3K Action",
        description:
          "HyperSmooth 6.0 video stabilization, HDR Video, waterproof 33ft",
        price: 299.99,
        oldPrice: 399.99,
        badge: "-25%",
        sold: 240,
        stockTotal: 280,
        rating: 4.7,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1565849904461-04a58ad377e0?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-67",
        category: "cameras",
        name: "Fujifilm X-T5 Mirrorless Camera",
        description: "40.2MP X-Trans CMOS 5 HR, 7-stop in-body stabilization",
        price: 1499.0,
        oldPrice: 1699.0,
        badge: "-12%",
        sold: 52,
        stockTotal: 65,
        rating: 4.8,
        ratingCount: 260,
        image:
          "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-68",
        category: "cameras",
        name: "DJI Osmo Pocket 3 Creator Combo",
        description: '1" CMOS Sensor, 4K 120fps, 2" rotatable OLED touchscreen',
        price: 569.0,
        oldPrice: 669.0,
        badge: "-15%",
        sold: 160,
        stockTotal: 180,
        rating: 4.9,
        ratingCount: 430,
        image:
          "https://images.unsplash.com/photo-1565849904461-04a58ad377e0?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-69",
        category: "cameras",
        name: "Insta360 X3 360 Action Camera",
        description:
          '1/2" 48MP sensors, 5.7K 360 video, FlowState stabilization',
        price: 349.99,
        oldPrice: 449.99,
        badge: "-22%",
        sold: 135,
        stockTotal: 160,
        rating: 4.6,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-70",
        category: "cameras",
        name: "Sony ZV-E10 4K Vlogging Camera",
        description: "24.2MP APS-C, directional 3-capsule mic with windscreen",
        price: 598.0,
        oldPrice: 699.99,
        badge: "-15%",
        sold: 180,
        stockTotal: 210,
        rating: 4.7,
        ratingCount: 380,
        image:
          "https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=500&q=80",
      },

      // --- Electronics & Smart Home (10 items) ---
      {
        id: "fs-71",
        category: "electronics",
        name: 'LG 55" Class C3 Series OLED 4K TV',
        description:
          "Self-lit OLED pixels, a9 AI Processor Gen6, Dolby Vision & Atmos",
        price: 1096.99,
        oldPrice: 1499.99,
        badge: "-27%",
        sold: 84,
        stockTotal: 100,
        rating: 4.9,
        ratingCount: 490,
        image:
          "https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-72",
        category: "electronics",
        name: 'Samsung 65" The Frame QLED 4K TV',
        description:
          "Art Mode, matte anti-reflection screen, customizable bezel",
        price: 1397.99,
        oldPrice: 1999.99,
        badge: "-30%",
        sold: 62,
        stockTotal: 80,
        rating: 4.7,
        ratingCount: 360,
        image:
          "https://images.unsplash.com/photo-1593784991095-a205069470b6?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-73",
        category: "electronics",
        name: "Dyson V15 Detect Cordless Vacuum",
        description:
          "Laser illuminates invisible dust, Piezo sensor, 60min runtime",
        price: 549.99,
        oldPrice: 749.99,
        badge: "-27%",
        sold: 145,
        stockTotal: 175,
        rating: 4.8,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1558317374-067fb5f30001?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-74",
        category: "electronics",
        name: "Roborock S8 Pro Ultra Robot Vacuum",
        description:
          "Self-washing, self-drying dock, VibraRise 2.0 mop, 6000Pa",
        price: 1099.99,
        oldPrice: 1599.99,
        badge: "-31%",
        sold: 58,
        stockTotal: 75,
        rating: 4.8,
        ratingCount: 290,
        image:
          "https://images.unsplash.com/photo-1558317374-067fb5f30001?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-75",
        category: "electronics",
        name: "Philips Hue White & Color Starter Kit",
        description:
          "4 A19 smart bulbs + Hue Bridge, 16 million colors, HomeKit",
        price: 139.99,
        oldPrice: 199.99,
        badge: "-30%",
        sold: 230,
        stockTotal: 270,
        rating: 4.7,
        ratingCount: 580,
        image:
          "https://images.unsplash.com/photo-1550524514-9646b9a896d8?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-76",
        category: "electronics",
        name: "Amazon Echo Show 10 (3rd Gen)",
        description: '10.1" HD screen that rotates automatically, 13MP camera',
        price: 189.99,
        oldPrice: 249.99,
        badge: "-24%",
        sold: 175,
        stockTotal: 210,
        rating: 4.6,
        ratingCount: 420,
        image:
          "https://images.unsplash.com/photo-1543512214-318c7553f230?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-77",
        category: "electronics",
        name: "Ring Video Doorbell Pro 2",
        description:
          "1536p HD head-to-toe video, 3D motion detection, Bird's Eye view",
        price: 179.99,
        oldPrice: 249.99,
        badge: "-28%",
        sold: 210,
        stockTotal: 250,
        rating: 4.7,
        ratingCount: 480,
        image:
          "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-78",
        category: "electronics",
        name: "Bose Smart Soundbar 600 Atmos",
        description:
          "Compact soundbar with Dolby Atmos and proprietary TrueSpace",
        price: 379.0,
        oldPrice: 499.0,
        badge: "-24%",
        sold: 120,
        stockTotal: 150,
        rating: 4.8,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-79",
        category: "electronics",
        name: "Anker Solix C1000 Power Station",
        description:
          "1056Wh LiFePO4 battery, 1800W AC, 58min fast wall recharge",
        price: 599.0,
        oldPrice: 999.0,
        badge: "-40%",
        sold: 75,
        stockTotal: 95,
        rating: 4.8,
        ratingCount: 220,
        image:
          "https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-80",
        category: "electronics",
        name: "Ecobee Smart Thermostat Premium",
        description:
          "Built-in smart speaker, indoor air quality monitor, SmartSensor",
        price: 189.99,
        oldPrice: 249.99,
        badge: "-24%",
        sold: 130,
        stockTotal: 160,
        rating: 4.7,
        ratingCount: 340,
        image:
          "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=500&q=80",
      },

      // --- Home & Kitchen (10 items) ---
      {
        id: "fs-81",
        category: "home",
        name: "Ninja DualZone 10-Qt Air Fryer",
        description:
          "2 independent nonstick baskets, Match Cook feature, 6-in-1",
        price: 139.99,
        oldPrice: 229.99,
        badge: "-39%",
        sold: 340,
        stockTotal: 380,
        rating: 4.8,
        ratingCount: 920,
        image:
          "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-82",
        category: "home",
        name: "Breville Barista Touch Espresso",
        description:
          "Automated touch screen, integrated grinder, 3s ThermoJet heat",
        price: 799.95,
        oldPrice: 999.95,
        badge: "-20%",
        sold: 82,
        stockTotal: 100,
        rating: 4.9,
        ratingCount: 410,
        image:
          "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-83",
        category: "home",
        name: "KitchenAid Artisan 5-Qt Stand Mixer",
        description: "10 speeds, tilt-head design, stainless bowl, Empire Red",
        price: 349.99,
        oldPrice: 449.99,
        badge: "-22%",
        sold: 165,
        stockTotal: 190,
        rating: 4.9,
        ratingCount: 780,
        image:
          "https://images.unsplash.com/photo-1594385208974-2e75f8d7bb48?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-84",
        category: "home",
        name: "De'Longhi Magnifica S Automatic Coffee",
        description: "Direct-to-brew system, 15-bar pump, manual frother wand",
        price: 499.95,
        oldPrice: 699.95,
        badge: "-29%",
        sold: 94,
        stockTotal: 120,
        rating: 4.7,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-85",
        category: "home",
        name: "Vitamix A3500 Ascent Series Blender",
        description:
          "5 program settings, touchscreen controls, self-detect containers",
        price: 579.95,
        oldPrice: 699.95,
        badge: "-17%",
        sold: 78,
        stockTotal: 95,
        rating: 4.9,
        ratingCount: 350,
        image:
          "https://images.unsplash.com/photo-1570222094114-d054a817e56b?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-86",
        category: "home",
        name: "Instant Pot Duo Crisp 8-Qt 11-in-1",
        description: "Pressure cooker + air fryer lid, EvenCrisp airflow tech",
        price: 119.99,
        oldPrice: 199.99,
        badge: "-40%",
        sold: 280,
        stockTotal: 320,
        rating: 4.7,
        ratingCount: 680,
        image:
          "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-87",
        category: "home",
        name: "Nespresso VertuoPlus Deluxe Machine",
        description:
          "Centrifusion extraction technology, brews 5 cup sizes, black",
        price: 129.99,
        oldPrice: 199.0,
        badge: "-35%",
        sold: 210,
        stockTotal: 250,
        rating: 4.8,
        ratingCount: 540,
        image:
          "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-88",
        category: "home",
        name: "Cosori 5.8-Qt Smart WiFi Air Fryer",
        description:
          "13 one-touch cooking presets, Alexa and mobile app control",
        price: 79.99,
        oldPrice: 119.99,
        badge: "-33%",
        sold: 310,
        stockTotal: 360,
        rating: 4.7,
        ratingCount: 740,
        image:
          "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-89",
        category: "home",
        name: "Cuisinart 14-Cup Food Processor",
        description:
          "Heavy-duty 720W motor, stainless steel slicing & shredding disc",
        price: 189.95,
        oldPrice: 249.95,
        badge: "-24%",
        sold: 135,
        stockTotal: 165,
        rating: 4.8,
        ratingCount: 390,
        image:
          "https://images.unsplash.com/photo-1570222094114-d054a817e56b?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-90",
        category: "home",
        name: "Anova Precision Cooker 3.0 Sous Vide",
        description:
          "1100 Watts, dual-band Wi-Fi, precise +/- 0.1°C temperature control",
        price: 139.0,
        oldPrice: 199.0,
        badge: "-30%",
        sold: 160,
        stockTotal: 195,
        rating: 4.8,
        ratingCount: 420,
        image:
          "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=500&q=80",
      },

      // --- Fashion & Footwear (10 items) ---
      {
        id: "fs-91",
        category: "fashion",
        name: "Nike Air Jordan 1 Retro High OG",
        description:
          "Classic high-top basketball sneaker, premium leather, Air sole",
        price: 134.99,
        oldPrice: 180.0,
        badge: "-25%",
        sold: 390,
        stockTotal: 420,
        rating: 4.9,
        ratingCount: 980,
        image:
          "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-92",
        category: "fashion",
        name: "Adidas Ultraboost Light Running Shoes",
        description:
          "Lightest BOOST foam yet, Continental Natural Rubber outsole",
        price: 119.99,
        oldPrice: 190.0,
        badge: "-37%",
        sold: 320,
        stockTotal: 360,
        rating: 4.8,
        ratingCount: 810,
        image:
          "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-93",
        category: "fashion",
        name: "Ray-Ban Aviator Classic Gold Sunglasses",
        description:
          "Crystal green G-15 lenses, gold metal frame, 100% UV protection",
        price: 114.99,
        oldPrice: 163.0,
        badge: "-29%",
        sold: 270,
        stockTotal: 300,
        rating: 4.8,
        ratingCount: 650,
        image:
          "https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-94",
        category: "fashion",
        name: "Seiko 5 Sports Automatic Diver Watch",
        description:
          "4R36 automatic movement, 100m water resistant, LumiBrite hands",
        price: 199.99,
        oldPrice: 295.0,
        badge: "-32%",
        sold: 160,
        stockTotal: 190,
        rating: 4.9,
        ratingCount: 440,
        image:
          "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-95",
        category: "fashion",
        name: "The North Face ThermoBall Eco Jacket",
        description:
          "100% post-consumer recycled synthetic insulation, packable",
        price: 139.99,
        oldPrice: 230.0,
        badge: "-39%",
        sold: 215,
        stockTotal: 250,
        rating: 4.7,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1544441893-675973e31985?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-96",
        category: "fashion",
        name: "Fossil Grant Chronograph Leather Watch",
        description:
          "Roman numeral indices, genuine brown leather strap, 44mm case",
        price: 79.99,
        oldPrice: 140.0,
        badge: "-43%",
        sold: 240,
        stockTotal: 280,
        rating: 4.6,
        ratingCount: 490,
        image:
          "https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-97",
        category: "fashion",
        name: "Samsonite Omni 2 Hardside 3-Piece Set",
        description:
          "Scratch-resistant polycarbonate, 360-degree dual spinner wheels",
        price: 199.99,
        oldPrice: 329.99,
        badge: "-39%",
        sold: 145,
        stockTotal: 170,
        rating: 4.8,
        ratingCount: 390,
        image:
          "https://images.unsplash.com/photo-1565026057447-bc90a3dceb87?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-98",
        category: "fashion",
        name: "Timberland 6-Inch Premium Waterproof Boot",
        description:
          "Direct-attach waterproof construction, 400g PrimaLoft insulation",
        price: 139.99,
        oldPrice: 198.0,
        badge: "-29%",
        sold: 280,
        stockTotal: 310,
        rating: 4.8,
        ratingCount: 710,
        image:
          "https://images.unsplash.com/photo-1520639888713-7851133b1ed0?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-99",
        category: "fashion",
        name: "Levi's Men's Sherpa Denim Trucker Jacket",
        description:
          "Classic denim silhouette with plush faux-Sherpa interior lining",
        price: 69.99,
        oldPrice: 128.0,
        badge: "-45%",
        sold: 310,
        stockTotal: 350,
        rating: 4.7,
        ratingCount: 680,
        image:
          "https://images.unsplash.com/photo-1576995853123-5a10305d93c0?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-100",
        category: "fashion",
        name: "Oakley Holbrook Polarized Sunglasses",
        description:
          "Prizm Sapphire lenses, lightweight O Matter stress-resistant frame",
        price: 109.99,
        oldPrice: 172.0,
        badge: "-36%",
        sold: 220,
        stockTotal: 260,
        rating: 4.8,
        ratingCount: 540,
        image:
          "https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-101",
        category: "phones",
        name: "Nothing Phone (2) 256GB",
        description: "Glyph Interface, 50MP dual camera, 120Hz OLED display",
        price: 599.0,
        oldPrice: 699.0,
        badge: "-14%",
        sold: 88,
        stockTotal: 110,
        rating: 4.6,
        ratingCount: 230,
        image:
          "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-102",
        category: "phones",
        name: "Motorola Edge 50 Pro 5G",
        description: "144Hz pOLED display, 50MP camera, 125W TurboPower",
        price: 549.99,
        oldPrice: 699.99,
        badge: "-21%",
        sold: 74,
        stockTotal: 100,
        rating: 4.5,
        ratingCount: 185,
        image:
          "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-103",
        category: "phones",
        name: "OnePlus Nord 4 5G 256GB",
        description: "Metal unibody, 120Hz AMOLED, 100W SUPERVOOC charging",
        price: 429.0,
        oldPrice: 529.0,
        badge: "-19%",
        sold: 112,
        stockTotal: 140,
        rating: 4.6,
        ratingCount: 205,
        image:
          "https://images.unsplash.com/photo-1567581935884-3349723552ca?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-104",
        category: "phones",
        name: "Samsung Galaxy A55 5G 128GB",
        description: "Super AMOLED 120Hz, OIS camera, durable metal frame",
        price: 379.99,
        oldPrice: 479.99,
        badge: "-21%",
        sold: 143,
        stockTotal: 175,
        rating: 4.5,
        ratingCount: 270,
        image:
          "https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-105",
        category: "phones",
        name: "Amazon Fire Max 11 Tablet 128GB",
        description: "11-inch display, octa-core processor, expandable storage",
        price: 179.99,
        oldPrice: 229.99,
        badge: "-22%",
        sold: 96,
        stockTotal: 125,
        rating: 4.4,
        ratingCount: 190,
        image:
          "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-106",
        category: "computing",
        name: "ASUS Zenbook 14 OLED Laptop",
        description: "Intel Core Ultra 7, 14-inch 3K OLED, 16GB RAM",
        price: 999.0,
        oldPrice: 1199.0,
        badge: "-17%",
        sold: 62,
        stockTotal: 80,
        rating: 4.7,
        ratingCount: 155,
        image:
          "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-107",
        category: "computing",
        name: "Lenovo ThinkPad E14 Gen 5",
        description: "14-inch WUXGA, Ryzen 7, 16GB RAM, 512GB SSD",
        price: 829.0,
        oldPrice: 999.0,
        badge: "-17%",
        sold: 81,
        stockTotal: 105,
        rating: 4.6,
        ratingCount: 180,
        image:
          "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-108",
        category: "computing",
        name: "Acer Swift Go 14 Laptop",
        description: "Intel Core Ultra 5, OLED screen, 16GB RAM",
        price: 749.99,
        oldPrice: 899.99,
        badge: "-17%",
        sold: 68,
        stockTotal: 90,
        rating: 4.5,
        ratingCount: 145,
        image:
          "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-109",
        category: "computing",
        name: "Dell UltraSharp 27-inch 4K Monitor",
        description: "IPS Black panel, USB-C hub, 4K UHD resolution",
        price: 479.99,
        oldPrice: 599.99,
        badge: "-20%",
        sold: 53,
        stockTotal: 75,
        rating: 4.7,
        ratingCount: 165,
        image:
          "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-110",
        category: "computing",
        name: "Logitech MX Keys S Combo",
        description: "Wireless keyboard and mouse, smart backlighting",
        price: 169.99,
        oldPrice: 219.99,
        badge: "-23%",
        sold: 132,
        stockTotal: 165,
        rating: 4.8,
        ratingCount: 310,
        image:
          "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-111",
        category: "audio",
        name: "Sony WH-1000XM5 Wireless Headphones",
        description: "Industry-leading noise cancellation, 30-hour battery",
        price: 329.99,
        oldPrice: 399.99,
        badge: "-18%",
        sold: 204,
        stockTotal: 250,
        rating: 4.8,
        ratingCount: 520,
        image:
          "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-112",
        category: "audio",
        name: "JBL Charge 5 Portable Speaker",
        description: "Waterproof Bluetooth speaker with built-in power bank",
        price: 129.95,
        oldPrice: 179.95,
        badge: "-28%",
        sold: 188,
        stockTotal: 225,
        rating: 4.7,
        ratingCount: 460,
        image:
          "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-113",
        category: "audio",
        name: "Sennheiser Momentum True Wireless 4",
        description: "Adaptive noise cancellation, lossless audio support",
        price: 249.95,
        oldPrice: 299.95,
        badge: "-17%",
        sold: 79,
        stockTotal: 105,
        rating: 4.6,
        ratingCount: 190,
        image:
          "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-114",
        category: "audio",
        name: "Sonos Era 100 Smart Speaker",
        description: "Stereo sound, Wi-Fi streaming, Alexa voice control",
        price: 199.0,
        oldPrice: 249.0,
        badge: "-20%",
        sold: 98,
        stockTotal: 125,
        rating: 4.7,
        ratingCount: 230,
        image:
          "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-115",
        category: "audio",
        name: "Audio-Technica AT-LP60X Turntable",
        description: "Fully automatic belt-drive stereo turntable",
        price: 149.0,
        oldPrice: 199.0,
        badge: "-25%",
        sold: 71,
        stockTotal: 95,
        rating: 4.6,
        ratingCount: 210,
        image:
          "https://images.unsplash.com/photo-1461360228754-6e81c478b882?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-116",
        category: "home",
        name: "Shark Stratos Cordless Vacuum",
        description: "DuoClean PowerFins, odor neutralizer, removable battery",
        price: 349.99,
        oldPrice: 499.99,
        badge: "-30%",
        sold: 112,
        stockTotal: 145,
        rating: 4.6,
        ratingCount: 280,
        image:
          "https://images.unsplash.com/photo-1558317374-067fb5f30001?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-117",
        category: "home",
        name: "Levoit Core 300S Smart Air Purifier",
        description: "HEPA filtration, app control, quiet sleep mode",
        price: 149.99,
        oldPrice: 199.99,
        badge: "-25%",
        sold: 176,
        stockTotal: 210,
        rating: 4.7,
        ratingCount: 390,
        image:
          "https://images.unsplash.com/photo-1585771724684-38269d6639fd?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-118",
        category: "home",
        name: "Roborock Q Revo Robot Vacuum",
        description: "LiDAR navigation, auto-empty dock, dual spinning mops",
        price: 699.99,
        oldPrice: 899.99,
        badge: "-22%",
        sold: 64,
        stockTotal: 85,
        rating: 4.8,
        ratingCount: 175,
        image:
          "https://images.unsplash.com/photo-1518444065439-e933c06ce9cd?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-119",
        category: "home",
        name: "Philips Hue White and Color Starter Kit",
        description: "Three smart bulbs and Bridge, app and voice control",
        price: 119.99,
        oldPrice: 179.99,
        badge: "-33%",
        sold: 153,
        stockTotal: 190,
        rating: 4.7,
        ratingCount: 320,
        image:
          "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=500&q=80",
      },
      {
        id: "fs-120",
        category: "home",
        name: "Dyson Purifier Cool Gen1 Fan",
        description: "Air purifier and cooling fan with sealed HEPA filtration",
        price: 399.99,
        oldPrice: 499.99,
        badge: "-20%",
        sold: 87,
        stockTotal: 115,
        rating: 4.6,
        ratingCount: 205,
        image:
          "https://images.unsplash.com/photo-1618941716939-553df3c45f9d?auto=format&fit=crop&w=500&q=80",
      },
    ];

    let currentCategory = "all";
    let visibleCount = flashProducts.length;

    function getFilteredProducts() {
      if (currentCategory === "all") {
        return flashProducts;
      }
      return flashProducts.filter((p) => p.category === currentCategory);
    }

    function renderCards() {
      const filtered = getFilteredProducts();
      const itemsToRender =
        currentCategory === "all" ? filtered.slice(0, visibleCount) : filtered;

      grid.innerHTML = itemsToRender
        .map((product) => {
          rememberProduct(product, "flash");
          const claimedPercent = Math.min(
            98,
            Math.max(
              20,
              Math.round(
                (product.sold / (product.stockTotal || product.sold + 30)) *
                  100,
              ),
            ),
          );

          return `
          <div class="product-card" data-id="${product.id}" data-category="${product.category}">
            <div class="product-badge">${product.badge}</div>
            <div class="product-image">
              <img src="${product.image}" alt="${product.name}" loading="lazy" onerror="this.src='https://placehold.co/500x500?text=${encodeURIComponent(product.name)}'">
              <button class="action-btn wishlist-toggle" type="button" data-id="${product.id}" title="Save to wishlist" aria-label="Save ${product.name} to wishlist" aria-pressed="false"><i class="far fa-heart"></i></button>
            </div>
            <div class="product-info">
              <h3 class="product-title" title="${product.name}">${product.name}</h3>
              <p class="product-description">${product.description}</p>
              <div class="product-price">
                <span class="current-price">$${product.price.toFixed(2)}</span>
                <span class="old-price">$${product.oldPrice.toFixed(2)}</span>
              </div>
              <div class="flash-progress">
                <div class="flash-progress-info">
                  <span><i class="fas fa-fire"></i> ${product.sold} sold</span>
                  <span>${claimedPercent}% claimed</span>
                </div>
                <div class="flash-progress-track">
                  <div class="flash-progress-fill" style="width: ${claimedPercent}%;"></div>
                </div>
              </div>
              <div class="product-meta">
                <div class="product-rating">
                  <div class="stars">
                    ${Array.from({ length: 5 }, (_, starIndex) => {
                      const filled = starIndex < Math.round(product.rating);
                      return `<i class="${filled ? "fas fa-star" : "far fa-star"}"></i>`;
                    }).join("")}
                  </div>
                  <span class="rating-count">(${product.ratingCount})</span>
                </div>
              </div>
              <button class="add-to-cart"><i class="fas fa-cart-plus"></i> Add to Cart</button>
            </div>
          </div>
        `;
        })
        .join("");
      renderCommerceItems();

      // Update Load More Controls
      const loadMoreContainer = document.getElementById(
        "flash-load-more-container",
      );
      const remainingCountSpan = document.getElementById(
        "flash-remaining-count",
      );
      const btnLoadMore = document.getElementById("btn-load-more-flash");

      if (loadMoreContainer) {
        if (currentCategory === "all" && visibleCount < filtered.length) {
          loadMoreContainer.style.display = "flex";
          const remaining = filtered.length - visibleCount;
          if (remainingCountSpan) remainingCountSpan.textContent = remaining;
          if (btnLoadMore) {
            btnLoadMore.innerHTML = `<i class="fas fa-plus"></i> Load More Deals (${remaining} remaining)`;
          }
        } else {
          loadMoreContainer.style.display = "none";
        }
      }
    }

    // Category filter button clicks
    const filterBtns = document.querySelectorAll(".flash-filter-btn");
    filterBtns.forEach((btn) => {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        filterBtns.forEach((b) => b.classList.remove("active"));
        this.classList.add("active");
        currentCategory = this.getAttribute("data-cat") || "all";
        visibleCount = flashProducts.length;
        renderCards();
      });
    });

    // Load More button
    const btnLoadMore = document.getElementById("btn-load-more-flash");
    if (btnLoadMore) {
      btnLoadMore.addEventListener("click", function (e) {
        e.preventDefault();
        visibleCount += 24;
        renderCards();
      });
    }

    // Show All Deals button
    const btnShowAll = document.getElementById("btn-show-all-flash");
    if (btnShowAll) {
      btnShowAll.addEventListener("click", function (e) {
        e.preventDefault();
        visibleCount = flashProducts.length;
        renderCards();
      });
    }

    // Header "View All (100)" link
    const viewAllLinks = document.querySelectorAll("a[href='#flash-sales']");
    viewAllLinks.forEach((link) => {
      link.addEventListener("click", function (e) {
        currentCategory = "all";
        visibleCount = flashProducts.length;
        const allBtn = document.querySelector(
          ".flash-filter-btn[data-cat='all']",
        );
        if (allBtn) {
          filterBtns.forEach((b) => b.classList.remove("active"));
          allBtn.classList.add("active");
        }
        renderCards();
      });
    });

    // Initial render
    renderCards();
  }

  // Export renderFlashSales to window
  window.renderFlashSales = renderFlashSales;
});
