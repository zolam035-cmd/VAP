
/************************************************************
 * VAP SOCIAL PLATFORM
 * COMPLETE FRONTEND APP.JS V4
 * Supabase + Cloudflare Worker V4 + Mux
 ************************************************************/

(() => {
"use strict";

/* ================= CONFIG ================= */

const cfg = window.VAP_CONFIG || {};
const $ = id => document.getElementById(id);

const SUPABASE_URL = cfg.SUPABASE_URL;
const SUPABASE_KEY = cfg.SUPABASE_ANON_KEY;

const API_BASE = String(
  cfg.API_BASE_URL ||
  cfg.BACKEND_URL ||
  "https://vap-backend.zolam035.workers.dev"
).replace(/\/+$/, "");

const MUX_UPLOAD_ENDPOINT =
  cfg.MUX_UPLOAD_ENDPOINT || API_BASE + "/api/mux-upload";

const ADMIN_EMAIL = "zolam035@gmail.com";
const TELEBIRR_NUMBER = "0907147307";

const sbLib = window.supabase;

if (!sbLib || !SUPABASE_URL || !SUPABASE_KEY) {
  console.error("VAP: Supabase configuration missing.");
  alert("Supabase configuration አልተገኘም። config.js ፈትሽ።");
  return;
}

const supabase = sbLib.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

let currentUser = null;
let currentProfile = null;
let currentLiveId = null;
let cameraStream = null;
let selectedPackage = null;
let currentFeed = [];
let authMode = "login";
let isAdmin = false;

/* ================= HELPERS ================= */

const escapeHTML = value =>
  String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);

function text(id, value) {
  const el = $(id);
  if (el) el.textContent = value ?? "";
}

function show(id) {
  const el = $(id);
  if (el) el.hidden = false;
}

function hide(id) {
  const el = $(id);
  if (el) el.hidden = true;
}

function status(id, message, error = false) {
  const el = $(id);
  if (!el) return;
  el.textContent = message;
  el.style.color = error ? "#ff6464" : "#d6b45b";
}

function money(value) {
  return Number(value || 0).toLocaleString("en-US") + " ETB";
}

function dateText(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
}

function notify(message) {
  alert(message);
}

function setBusy(id, busy, busyText = "Please wait...") {
  const el = $(id);
  if (!el) return;
  if (busy) {
    el.dataset.oldText = el.textContent;
    el.disabled = true;
    el.textContent = busyText;
  } else {
    el.disabled = false;
    if (el.dataset.oldText) {
      el.textContent = el.dataset.oldText;
    }
  }
}

async function getToken() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

async function api(path, options = {}) {
  const token = await getToken();

  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (token) {
    headers.Authorization = "Bearer " + token;
  }

  const response = await fetch(API_BASE + path, {
    ...options,
    headers
  });

  let data = {};

  try {
    data = await response.json();
  } catch {
    throw new Error("Backend returned an invalid response.");
  }

  if (!response.ok || data.success === false) {
    throw new Error(data.error || "Backend request failed.");
  }

  return data;
}

/* ================= NAVIGATION ================= */

function page(name) {
  document.querySelectorAll("[data-page]").forEach(el => {
    const target = el.dataset.page;
    el.classList.toggle("active", target === name);
  });

  document.querySelectorAll(
    ".page, .app-page, [id$='Page']"
  ).forEach(el => {
    if (el.id) {
      el.hidden = el.id !== name &&
        el.id !== name.replace("Page", "") + "Page";
    }
  });

  const target = $(name);
  if (target) target.hidden = false;

  if (name === "feedPage" || name === "feed") loadFeed();
  if (name === "profilePage" || name === "profile") loadProfile();
  if (name === "walletPage") loadWallet();
  if (name === "adminPage") loadAdminPayments();
  if (name === "livePage") loadGiftCatalog();
}

window.page = page;

document.querySelectorAll("[data-page]").forEach(el => {
  el.addEventListener("click", () => {
    page(el.dataset.page);
  });
});

/* ================= AUTH ================= */

function openAuth(mode = "login") {
  authMode = mode;
  const modal = $("authModal");
  if (modal) modal.hidden = false;

  text("authTitle", mode === "signup" ? "Create Account" : "Welcome Back");
  text("authSubmit", mode === "signup" ? "Create Account" : "Login");
  text("authSwitchText",
    mode === "signup"
      ? "Already have an account? Login"
      : "New to VAP? Create account"
  );

  const name = $("authName");
  if (name) name.hidden = mode !== "signup";
}

function closeAuth() {
  hide("authModal");
}

$("authOpen")?.addEventListener("click", () => openAuth("login"));
$("authSwitch")?.addEventListener("click", () => {
  openAuth(authMode === "login" ? "signup" : "login");
});

$("authForm")?.addEventListener("submit", async e => {
  e.preventDefault();

  const email = $("authEmail")?.value.trim();
  const password = $("authPassword")?.value;
  const name = $("authName")?.value.trim();

  if (!email || !password) {
    status("authMessage", "Email and password are required.", true);
    return;
  }

  setBusy("authSubmit", true, "Please wait...");

  try {
    if (authMode === "signup") {
      if (password.length < 8) {
        throw new Error("Password must be at least 8 characters.");
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: name || "VAP User" }
        }
      });

      if (error) throw error;

      if (data.user && data.session) {
        await createProfile(data.user, name);
      }

      status(
        "authMessage",
        data.session
          ? "Account created successfully!"
          : "Check your email to confirm your account."
      );

    } else {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      await initializeUser(data.user);
      closeAuth();
      notify("Welcome to VAP!");
    }

  } catch (err) {
    status("authMessage", err.message, true);
  } finally {
    setBusy("authSubmit", false);
  }
});

async function createProfile(user, name) {
  const { error } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      display_name: name || user.user_metadata?.display_name || "VAP User"
    }, { onConflict: "id" });

  if (error) console.error("Profile creation:", error);
}

async function initializeUser(user) {
  currentUser = user;
  isAdmin = user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  await createProfile(
    user,
    user.user_metadata?.display_name
  );

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  currentProfile = data || null;

  updateAuthUI();
  await loadWallet();
  await loadFeed();
}

function updateAuthUI() {
  const loggedIn = !!currentUser;

  const authButton = $("authOpen");
  if (authButton) {
    authButton.textContent = loggedIn ? "Logout" : "Login";
    authButton.onclick = loggedIn ? signOut : () => openAuth("login");
  }

  const profileTop = $("profileTop");
  if (profileTop) {
    profileTop.textContent =
      currentProfile?.display_name || "Profile";
  }

  if (isAdmin) {
    const adminButton = document.createElement("button");
    adminButton.textContent = "Admin";
    adminButton.dataset.page = "adminPage";
    adminButton.onclick = () => page("adminPage");

    const profileContent = $("profileContent");
    if (profileContent && !$("vapAdminButton")) {
      adminButton.id = "vapAdminButton";
      profileContent.prepend(adminButton);
    }
  }
}

async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) return notify(error.message);

  currentUser = null;
  currentProfile = null;
  isAdmin = false;
  currentLiveId = null;

  updateAuthUI();
  page("feedPage");
}

supabase.auth.onAuthStateChange(async (event, session) => {
  if (session?.user) {
    currentUser = session.user;
    setTimeout(() => initializeUser(session.user), 0);
  } else if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    isAdmin = false;
    updateAuthUI();
  }
});

/* ================= VIDEO FEED ================= */

async function loadFeed() {
  const container = $("feed");
  if (!container) return;

  container.innerHTML = "<p>Loading videos...</p>";

  const { data, error } = await supabase
    .from("videos")
    .select(`
      id,user_id,caption,title,tags,playback_id,created_at,
      profiles(display_name,avatar_url)
    `)
    .eq("status", "ready")
    .not("playback_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    container.innerHTML =
      "<p>Could not load videos. Please refresh.</p>";
    console.error(error);
    return;
  }

  currentFeed = data || [];

  if (!currentFeed.length) {
    container.innerHTML = "<p>No videos yet. Be the first creator!</p>";
    return;
  }

  container.innerHTML = currentFeed.map(video => {
    const playback = encodeURIComponent(video.playback_id);
    const caption = escapeHTML(video.caption || video.title || "");
    const creator = escapeHTML(
      video.profiles?.display_name || "VAP Creator"
    );

    return `
      <article class="vap-video-card" data-video="${video.id}">
        <video
          class="vap-video"
          controls
          playsinline
          preload="metadata"
          data-playback="${playback}">
        </video>
        <div class="vap-video-info">
          <strong>${creator}</strong>
          <p>${caption}</p>
          <div class="vap-video-actions">
            <button data-like="${video.id}">❤️ Like</button>
            <button data-comment="${video.id}">💬 Comment</button>
            <button data-follow="${video.user_id}">＋ Follow</button>
            <button data-report="${video.id}">⚑ Report</button>
          </div>
          <div id="comments-${video.id}"></div>
        </div>
      </article>
    `;
  }).join("");

  container.querySelectorAll("video[data-playback]").forEach(video => {
    const playback = decodeURIComponent(video.dataset.playback);
    const src = `https://stream.mux.com/${playback}.m3u8`;

    if (window.Hls && Hls.isSupported()) {
      const hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
    }
  });
}

$("feed")?.addEventListener("click", async e => {
  const like = e.target.closest("[data-like]");
  const comment = e.target.closest("[data-comment]");
  const follow = e.target.closest("[data-follow]");
  const report = e.target.closest("[data-report]");

  if (like) await toggleLike(like.dataset.like);
  if (comment) await addComment(comment.dataset.comment);
  if (follow) await toggleFollow(follow.dataset.follow);
  if (report) await reportVideo(report.dataset.report);
});

/* ================= LIKES ================= */

async function toggleLike(videoId) {
  if (!currentUser) return openAuth();

  const { data: existing, error: readError } = await supabase
    .from("likes")
    .select("id")
    .eq("video_id", videoId)
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (readError) return notify(readError.message);

  if (existing) {
    const { error } = await supabase
      .from("likes")
      .delete()
      .eq("id", existing.id);

    if (error) notify(error.message);
    else notify("Like removed.");

  } else {
    const { error } = await supabase
      .from("likes")
      .insert({
        video_id: videoId,
        user_id: currentUser.id
      });

    if (error) notify(error.message);
    else notify("❤️ Liked!");
  }
}

/* ================= COMMENTS ================= */

async function addComment(videoId) {
  if (!currentUser) return openAuth();

  const value = prompt("Write your comment:");
  if (!value?.trim()) return;

  const { error } = await supabase
    .from("comments")
    .insert({
      video_id: videoId,
      user_id: currentUser.id,
      content: value.trim()
    });

  if (error) return notify(error.message);

  notify("Comment added.");
  loadComments(videoId);
}

async function loadComments(videoId) {
  const target = $("comments-" + videoId);
  if (!target) return;

  const { data, error } = await supabase
    .from("comments")
    .select("content,created_at,profiles(display_name)")
    .eq("video_id", videoId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) return;

  target.innerHTML = (data || []).map(c => `
    <p>
      <strong>${escapeHTML(c.profiles?.display_name || "User")}</strong>:
      ${escapeHTML(c.content)}
    </p>
  `).join("");
}

/* ================= FOLLOW ================= */

async function toggleFollow(targetId) {
  if (!currentUser) return openAuth();
  if (targetId === currentUser.id) {
    return notify("You cannot follow yourself.");
  }

  const { data, error: readError } = await supabase
    .from("follows")
    .select("id")
    .eq("follower_id", currentUser.id)
    .eq("following_id", targetId)
    .maybeSingle();

  if (readError) return notify(readError.message);

  if (data) {
    const { error } = await supabase
      .from("follows")
      .delete()
      .eq("id", data.id);

    if (error) notify(error.message);
    else notify("Unfollowed.");

  } else {
    const { error } = await supabase
      .from("follows")
      .insert({
        follower_id: currentUser.id,
        following_id: targetId
      });

    if (error) notify(error.message);
    else notify("Following!");
  }
}

/* ================= REPORT VIDEO ================= */

async function reportVideo(videoId) {
  if (!currentUser) return openAuth();

  const reason = prompt("Why are you reporting this video?");
  if (!reason?.trim()) return;

  const { error } = await supabase
    .from("reports")
    .insert({
      reporter_id: currentUser.id,
      video_id: videoId,
      reason: reason.trim(),
      status: "pending"
    });

  if (error) notify(error.message);
  else notify("Report submitted.");
}

/* ================= SEARCH ================= */

$("searchInput")?.addEventListener("input", async e => {
  const q = e.target.value.trim();
  if (q.length < 2) {
    const box = $("searchResults");
    if (box) box.innerHTML = "";
    return;
  }

  const { data, error } = await supabase
    .from("videos")
    .select("id,caption,title,playback_id")
    .eq("status", "ready")
    .or(`caption.ilike.%${q}%,title.ilike.%${q}%`)
    .limit(20);

  const box = $("searchResults");
  if (!box) return;

  if (error) {
    box.textContent = "Search failed.";
    return;
  }

  box.innerHTML = (data || []).map(v => `
    <div class="search-result">
      <strong>${escapeHTML(v.title || v.caption || "Video")}</strong>
      <button data-open-video="${v.id}">View</button>
    </div>
  `).join("");
});

/* ================= VIDEO UPLOAD ================= */

$("videoFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  text("fileName", file ? file.name : "No file selected");
});

$("uploadBtn")?.addEventListener("click", uploadVideo);

async function uploadVideo() {
  if (!currentUser) return openAuth();

  const file = $("videoFile")?.files?.[0];
  const caption = $("videoTitle")?.value.trim() || "";
  const tags = $("videoTags")?.value.trim() || "";

  if (!file) return status("uploadStatus", "Choose a video first.", true);

  if (!file.type.startsWith("video/")) {
    return status("uploadStatus", "Please choose a video file.", true);
  }

  if (file.size > 500 * 1024 * 1024) {
    return status("uploadStatus", "Video is larger than 500 MB.", true);
  }

  setBusy("uploadBtn", true, "Preparing upload...");

  try {
    const token = await getToken();

    const response = await fetch(MUX_UPLOAD_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token
      },
      body: JSON.stringify({
        caption: caption || file.name
      })
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "Upload initialization failed.");
    }

    status("uploadStatus", "Uploading video...");

    const uploadResponse = await fetch(result.uploadUrl, {
      method: "PUT",
      body: file
    });

    if (!uploadResponse.ok) {
      throw new Error("Mux video upload failed.");
    }

    status(
      "uploadStatus",
      "Upload complete! Video is processing. It will appear when ready."
    );

    if ($("videoFile")) $("videoFile").value = "";
    if ($("videoTitle")) $("videoTitle").value = "";
    if ($("videoTags")) $("videoTags").value = "";
    text("fileName", "");

  } catch (err) {
    status("uploadStatus", err.message, true);
  } finally {
    setBusy("uploadBtn", false);
  }
}

/* ================= PROFILE ================= */

async function loadProfile() {
  const box = $("profileContent");
  if (!box) return;

  if (!currentUser) {
    box.innerHTML = "<p>Please login to view your profile.</p>";
    return;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .maybeSingle();

  currentProfile = profile || currentProfile;

  const { count: videoCount } = await supabase
    .from("videos")
    .select("*", { count: "exact", head: true })
    .eq("user_id", currentUser.id);

  const { count: followerCount } = await supabase
    .from("follows")
    .select("*", { count: "exact", head: true })
    .eq("following_id", currentUser.id);

  box.innerHTML = `
    <div class="vap-profile">
      <h2>${escapeHTML(profile?.display_name || "VAP User")}</h2>
      <p>${escapeHTML(profile?.bio || "")}</p>
      <p>Videos: ${videoCount || 0}</p>
      <p>Followers: ${followerCount || 0}</p>
      <p>${escapeHTML(currentUser.email)}</p>
      <button id="editProfileBtn">Edit Profile</button>
      <button id="logoutBtn">Logout</button>
      <button data-page="walletPage">My Wallet</button>
      ${isAdmin ? '<button data-page="adminPage">Admin Dashboard</button>' : ""}
    </div>
  `;

  $("logoutBtn")?.addEventListener("click", signOut);

  $("editProfileBtn")?.addEventListener("click", editProfile);
}

async function editProfile() {
  const name = prompt(
    "Display name:",
    currentProfile?.display_name || ""
  );

  if (name === null) return;

  const bio = prompt("Bio:", currentProfile?.bio || "");
  if (bio === null) return;

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: name.trim(),
      bio: bio.trim()
    })
    .eq("id", currentUser.id);

  if (error) return notify(error.message);

  await loadProfile();
  notify("Profile updated.");
}

/* ================= WALLET ================= */

const COIN_PACKAGES = [
  { id: "coins_50", price: 50, coins: 500 },
  { id: "coins_100", price: 100, coins: 1100 },
  { id: "coins_250", price: 250, coins: 3000 },
  { id: "coins_500", price: 500, coins: 6500 },
  { id: "coins_1000", price: 1000, coins: 14000 }
];

async function loadWallet() {
  if (!currentUser) return;

  const { data, error } = await supabase
    .from("wallets")
    .select("coins,diamonds")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) console.error("Wallet:", error);

  text("walletCoins", (data?.coins || 0).toLocaleString());
  text("walletDiamonds", (data?.diamonds || 0).toLocaleString());

  renderPackages();
  await loadPaymentHistory();
}

function renderPackages() {
  const box = $("coinPackages");
  if (!box) return;

  box.innerHTML = COIN_PACKAGES.map(p => `
    <button class="coin-package"
      data-package="${p.id}">
      <strong>${p.coins.toLocaleString()} Coins</strong>
      <span>${p.price} ETB</span>
    </button>
  `).join("");

  box.querySelectorAll("[data-package]").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedPackage = btn.dataset.package;

      document.querySelectorAll(".coin-package").forEach(b => {
        b.classList.toggle(
          "selected",
          b.dataset.package === selectedPackage
        );
      });

      text("selectedPackage", selectedPackage);
    });
  });
}

$("coinPackages")?.addEventListener("click", e => {
  const btn = e.target.closest("[data-package]");
  if (!btn) return;

  selectedPackage = btn.dataset.package;
  text("selectedPackage", selectedPackage);
});

async function createCoinPayment() {
  if (!currentUser) return openAuth();

  if (!selectedPackage) {
    return status("paymentStatus", "Select a coin package first.", true);
  }

  try {
    const result = await api("/api/payment/create", {
      method: "POST",
      body: JSON.stringify({
        packageId: selectedPackage,
        paymentMethod: "telebirr"
      })
    });

    window.VAP_CURRENT_ORDER = result.orderId;

    status(
      "paymentStatus",
      `Send ${result.amountETB} ETB to Telebirr ${result.paymentNumber}. Then enter your transaction ID below.`
    );

    text("selectedPackage", result.coins + " coins");

  } catch (err) {
    status("paymentStatus", err.message, true);
  }
}

const paymentCreateButton = $("buyCoinsBtn");
paymentCreateButton?.addEventListener("click", createCoinPayment);

$("submitPaymentReference")?.addEventListener("click", async () => {
  if (!currentUser) return openAuth();

  const orderId = window.VAP_CURRENT_ORDER;
  const transactionId = $("paymentReference")?.value.trim();

  if (!orderId) {
    return status(
      "paymentStatus",
      "Create a payment order first.",
      true
    );
  }

  if (!transactionId) {
    return status(
      "paymentStatus",
      "Enter your Telebirr transaction ID.",
      true
    );
  }

  setBusy("submitPaymentReference", true, "Submitting...");

  try {
    const result = await api("/api/payment/reference", {
      method: "POST",
      body: JSON.stringify({
        orderId,
        transactionId
      })
    });

    status("paymentStatus", result.message);
    if ($("paymentReference")) $("paymentReference").value = "";

    await loadPaymentHistory();

  } catch (err) {
    status("paymentStatus", err.message, true);
  } finally {
    setBusy("submitPaymentReference", false);
  }
});

async function loadPaymentHistory() {
  const box = $("paymentHistory");
  if (!box || !currentUser) return;

  const { data, error } = await supabase
    .from("payment_orders")
    .select("id,amount_etb,coins,status,payment_reference,created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    box.textContent = "Payment history unavailable.";
    return;
  }

  box.innerHTML = (data || []).map(p => `
    <div class="payment-history-item">
      <strong>${money(p.amount_etb)}</strong>
      <span>${Number(p.coins).toLocaleString()} coins</span>
      <span>${escapeHTML(p.status)}</span>
      <small>${escapeHTML(dateText(p.created_at))}</small>
    </div>
  `).join("") || "<p>No payments yet.</p>";
}

/* ================= ADMIN PAYMENTS ================= */

$("refreshPaymentsBtn")?.addEventListener(
  "click",
  loadAdminPayments
);

async function loadAdminPayments() {
  const box = $("adminPayments");
  if (!box) return;

  if (!currentUser || !isAdmin) {
    box.innerHTML = "<p>Admin access required.</p>";
    return;
  }

  box.innerHTML = "<p>Loading pending payments...</p>";

  try {
    const result = await api("/api/admin/payments", {
      method: "GET"
    });

    const payments = result.payments || [];

    if (!payments.length) {
      box.innerHTML = "<p>No pending payments.</p>";
      return;
    }

    box.innerHTML = payments.map(p => `
      <div class="admin-payment-card">
        <p><strong>Order:</strong> ${escapeHTML(p.id)}</p>
        <p><strong>User:</strong> ${escapeHTML(p.user_id)}</p>
        <p><strong>Package:</strong> ${escapeHTML(p.package_id)}</p>
        <p><strong>Amount:</strong> ${money(p.amount_etb)}</p>
        <p><strong>Coins:</strong> ${Number(p.coins).toLocaleString()}</p>
        <p><strong>Transaction ID:</strong>
          ${escapeHTML(p.payment_reference || "Not submitted")}
        </p>
        <p><strong>Date:</strong> ${escapeHTML(dateText(p.created_at))}</p>
        <button data-approve="${p.id}">Approve</button>
        <button data-reject="${p.id}">Reject</button>
      </div>
    `).join("");

  } catch (err) {
    box.innerHTML =
      `<p>${escapeHTML(err.message)}</p>`;
  }
}

$("adminPayments")?.addEventListener("click", async e => {
  const approve = e.target.closest("[data-approve]");
  const reject = e.target.closest("[data-reject]");

  if (approve) {
    const confirmed = confirm(
      "Have you verified this payment in Telebirr?"
    );

    if (!confirmed) return;

    await adminPaymentAction(
      "approve",
      approve.dataset.approve
    );
  }

  if (reject) {
    if (!confirm("Reject this payment?")) return;

    await adminPaymentAction(
      "reject",
      reject.dataset.reject
    );
  }
});

async function adminPaymentAction(action, orderId) {
  try {
    const result = await api(
      `/api/admin/payment/${action}`,
      {
        method: "POST",
        body: JSON.stringify({ orderId })
      }
    );

    notify(result.message || "Payment updated.");
    await loadAdminPayments();
    await loadWallet();

  } catch (err) {
    notify(err.message);
  }
}

/* ================= LIVE CAMERA ================= */

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return status("liveStatus", "Camera is not supported.", true);
  }

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: true
    });

    const video = $("cameraPreview");

    if (video) {
      video.srcObject = cameraStream;
      video.muted = true;
      await video.play().catch(() => {});
    }

    status("liveStatus", "Camera preview ready.");

  } catch (err) {
    status("liveStatus", "Camera permission denied: " + err.message, true);
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  const video = $("cameraPreview");
  if (video) video.srcObject = null;
}

$("cameraSwitchBtn")?.addEventListener("click", async () => {
  stopCamera();
  await startCamera();
});

async function createLive() {
  if (!currentUser) return openAuth();

  const title = $("liveTitle")?.value.trim() || "VAP LIVE";

  try {
    status("liveStatus", "Creating LIVE session...");

    const result = await api("/api/live/create", {
      method: "POST",
      body: JSON.stringify({ title })
    });

    currentLiveId = result.liveId;

    status(
      "liveStatus",
      "LIVE session created. Connect an RTMP encoder to broadcast."
    );

    text("liveState", result.status || "scheduled");
    text("liveViewerCount", "0");

    const go = $("goLiveBtn");
    const end = $("endLiveBtn");

    if (go) go.disabled = true;
    if (end) end.disabled = false;

    // Private stream key is shown only to the signed-in host.
    // Never share it publicly.
    const details = [
      "LIVE session created.",
      "",
      "RTMPS Server:",
      result.ingestUrl,
      "",
      "Stream Key:",
      result.streamKey,
      "",
      "Keep your stream key private."
    ].join("\n");

    alert(details);

  } catch (err) {
    status("liveStatus", err.message, true);
  }
}

async function endLive() {
  if (!currentLiveId) {
    return status("liveStatus", "No active LIVE session.", true);
  }

  try {
    const result = await api("/api/live/end", {
      method: "POST",
      body: JSON.stringify({
        liveId: currentLiveId
      })
    });

    text("liveState", result.status || "ended");
    status("liveStatus", "LIVE session ended.");

    currentLiveId = null;

    if ($("goLiveBtn")) $("goLiveBtn").disabled = false;
    if ($("endLiveBtn")) $("endLiveBtn").disabled = true;

    stopCamera();

  } catch (err) {
    status("liveStatus", err.message, true);
  }
}

$("goLiveBtn")?.addEventListener("click", async () => {
  await startCamera();
  await createLive();
});

$("endLiveBtn")?.addEventListener("click", endLive);

/* ================= LIVE PLAYBACK ================= */

async function loadLiveSessions() {
  const { data, error } = await supabase
    .from("live_sessions_public")
    .select("id,host_id,title,playback_id,status,viewer_count,started_at")
    .eq("status", "active")
    .order("started_at", { ascending: false })
    .limit(20);

  if (error) {
    console.error("LIVE sessions:", error);
    return [];
  }

  return data || [];
}

/* ================= GIFT CATALOG ================= */

async function loadGiftCatalog() {
  const box = $("giftsGrid");
  if (!box) return;

  const { data, error } = await supabase
    .from("gift_catalog")
    .select("id,name,name_am,style,image_url,price_coins,active")
    .eq("active", true)
    .order("price_coins");

  if (error) {
    box.innerHTML = "<p>Gift catalog unavailable.</p>";
    return;
  }

  box.innerHTML = (data || []).map(g => `
    <div class="gift-item">
      ${g.image_url
        ? `<img src="${escapeHTML(g.image_url)}" alt="${escapeHTML(g.name)}">`
        : ""}
      <strong>${escapeHTML(g.name_am || g.name)}</strong>
      <span>🪙 ${Number(g.price_coins).toLocaleString()}</span>
    </div>
  `).join("") || "<p>No gifts available.</p>";
}

/* ================= LIVE CHAT NOTICE ================= */

$("sendLiveChatBtn")?.addEventListener("click", () => {
  notify(
    "LIVE chat sending is not enabled yet. A secure chat backend is required."
  );
});

/* ================= SERVICE WORKER ================= */

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .catch(err => console.warn("Service worker:", err));
  });
}

/* ================= INITIALIZE ================= */

async function initialize() {
  try {
    const { data, error } = await supabase.auth.getSession();

    if (error) throw error;

    if (data.session?.user) {
      await initializeUser(data.session.user);
    } else {
      updateAuthUI();
      await loadFeed();
    }

  } catch (err) {
    console.error("VAP initialization:", err);
  }
}

initialize();

window.VAP = {
  supabase,
  loadFeed,
  loadWallet,
  loadProfile,
  loadAdminPayments,
  loadLiveSessions,
  startCamera,
  stopCamera,
  createLive,
  endLive,
  signOut
};

})();
