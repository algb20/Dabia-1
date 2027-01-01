"use client"

import { useState, useLayoutEffect, useCallback, useMemo, memo, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import useSWR, { mutate } from "swr"
import useSWRInfinite from "swr/infinite"
import { isDemoListing, mergePages } from "@/lib/dabia/catalogue"
import { gallery } from "@/lib/dabia/media"
import ProductGallery from "@/components/product-gallery"
import { useUserAuth, requestBrowserGeo, geoAlreadyAsked } from "@/hooks/use-user-auth"
import { setPiAccessToken } from "@/lib/dabia/auth-headers"
import { getCountryFlag, COUNTRIES } from "@/lib/countries"
import { usePiNetworkAuthentication } from "@/hooks/use-pi-network-authentication"
import { useTranslation, LANGUAGES } from "@/hooks/use-translation"
import { supabase, getProducts, getProductsPage, createOrder, getOrdersByBuyer, addWalletTransaction, getWalletBalance, getRealNotifications, toggleLike, getLikeCount, isLikedByUser, recordShare, getShareCount, addComment, getComments, updateComment, deleteComment, sharePostFromProduct, createTextPost, createPoll, votePoll, getFeedPosts, getSocialFeed, getPostsByUser, togglePinPost, deletePost, updatePost, hasReposted, undoRepost, followUser, unfollowUser, getFollowingSet, getFollowing, setFollowNotify, isFollowing, getFollowCounts, searchAccounts, getGroups, getDMUnreadCount, openDMThread, getSellerTrust, getNotificationsUnread, markNotificationsRead, reportContent, recordProductView, processMentions, createAuction, getLiveAuctions, getAuctionById, placeBid, getAuctionBids, subscribeToAuction, endAuction, createGroupDeal, getOpenGroupDeals, joinGroupDeal, createAnnouncement, getRealPlatformStats, getProductById, toggleSaveProduct, isProductSaved, getSavedProducts, toggleSavePost, isPostSaved, getSavedPosts, repostPost, addOrUpdateReview, getProductReviews, getTrendScores, getTrendingProducts, getActiveDeals, getRecommendations, getProductsByCountry, createStream, startStream, getLiveStreams, getUpcomingStreams, setHideLocation, togglePostLike, getPostLikeCount, isPostLikedByUser, recordPostShare, getPostShareCount, getPostCommentCount, type DBLiveStream, type DBProduct, type RealNotif, type DBComment, type DBUser, type DBPost, type DBPoll, type DBAuction, type DBGroupDeal, type RealPlatformStats, type DBReview, type DBOrder } from "@/lib/dabia/db"
import { Progress } from "@/components/ui/progress"
import { rankByImageSimilarity } from "@/lib/image-search"
import { LiveStreamRoom } from "@/components/live-stream"
import { CommentsThread } from "@/components/comments-thread"
import { PiBrowserGate } from "@/components/pi-browser-gate"
import { ConnectionsModal } from "@/components/connections-modal"
import DiscoverFab from "@/components/discover-fab"
import { usePiMode } from "@/components/pi-mode"
import {
  Home, Search, User, Sparkles, Bell, Star,
  BarChart3, Wallet, Shield, CheckCircle2,
  Flame, Crown, BadgeCheck, X, ShoppingCart, Share2,
  BookmarkPlus, Tag, ChevronRight, Lock, Plus, Truck,
  Lightbulb, Send, UserPlus, CheckCheck, Layers, Heart, TrendingUp,
  ArrowRight, ShieldCheck, Store, LayoutGrid, Hexagon, Package,
  Building, Receipt, Activity, Zap, Radio, Users, Compass, Clock, Loader2, AlertCircle, Edit3, Globe2, LogIn, MessageCircle, Users2, Instagram, Twitter, Eye, EyeOff, Megaphone, Moon, Sun, Repeat2, Pin, Bookmark, Mic, ImageIcon, Video, CalendarClock, MoreHorizontal, Trash2, BellOff,
  MapPin, Navigation, ChevronDown, Download, Gavel,
  Info,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

// ─── Pi SDK global type (declared again locally for type-safety in this file) ─
declare global {
  interface Window {
    Pi?: {
      init: (cfg: { version: string; sandbox?: boolean }) => void
      authenticate: (scopes: string[], onIncomplete: (payment: any) => void) => Promise<{ user: { uid: string; username: string }; accessToken: string }>
      createPayment: (data: any, callbacks: any) => void
    }
  }
}

// ─── Push Notification Helpers ────────────────────────────────────────────────
function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr.buffer as ArrayBuffer
}
function arrayBufferToBase64(buf: ArrayBuffer | null): string {
  if (!buf) return ""
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

// ─── Types ────────────────────────────────────────────────────────────────────
type Tab         = "home" | "discover" | "space" | "business" | "profile" | "social"
type SortKey     = "smart" | "price" | "rating" | "distance"
type AccountType = "standard" | "premium" | "official"
type AuctionStatus = "live" | "ended" | "scheduled"
type SubTier     = "free" | "pro" | "enterprise"
type NotifType   = "price_drop" | "new_arrival" | "trending" | "order" | "auction" | "group_invite"

interface Review       { id: number; author: string; rating: number; body: string; purchaseTxId: string; verified: boolean; timestamp: string }
interface MerchantOffer { merchantName: string; accountType: AccountType; price: number; currency: "π"; inStock: boolean; deliveryDays: number; isOfficial: boolean; verified: boolean; rating: number | null; soldCount: number }
interface TrustIndex   { total: number; breakdown: { sales: number; reviews: number; reliability: number; activity: number }; verifiedSalesCount: number }
// null حتى يصل السجلّ الحقيقي من القاعدة — لا رقم مُقدَّر
interface Product      { id: number; name: string; price: number; originalPrice?: number; dealEndsAt?: string; dealLabel?: string; currency: "π"; image: string; images?: string[]; videoUrl?: string; rating: number; reviewCount: number; reviews: Review[]; trend: "hot" | "up" | "new" | "stable"; distance: string; verified: boolean; blockchainId: string; reviewProof: { rating: number; count: number } | null; trustIndex: TrustIndex | null; category: string; seller: string; sellerUserId?: string; sellerCountry?: string; sellerTrust: number; sold: number; liked: boolean; saved: boolean; badge?: "bestseller" | "premium" | "exclusive" | "rising"; isSponsored: boolean; location: { city: string }; viewCount: number; sellerAccountType?: AccountType; merchantOffers?: MerchantOffer[] }
interface Auction      { id: string; productName: string; image: string; currentBid: number; minIncrement: number; currency: "π"; endsAt: string; status: AuctionStatus; bidCount: number; seller: string; blockchainId: string; verified: boolean }
interface GroupShop    { id: string; productId: number; productName: string; image: string; originalPrice: number; groupPrice: number; currency: "π"; membersJoined: number; membersNeeded: number; endsAt: string; shareCode: string; status: "open" | "full" | "completed"; createdBy: string }
interface Notif        { id: number; type: NotifType; title: string; body: string; time: string; read: boolean }
interface Subscription { userId: string; tier: SubTier; expiresAt: string; features: string[]; paidInPi: number }
interface TransparencyStats { confirmedTx: number; volumePi: number; activeUsers: number; verifiedProducts: number; fraudCaught: number; serverUptimePct: number; blockHeight: number }

// ── ما يستحقّ أن يُسمّى ثقة ─────────────────────────────────────────────────
// This returned a percentage that looked like a measurement and was not one.
// It started every seller at 15–30 points for their account tier, added 20
// unconditionally, and filled the rest from review count and rating. The
// floor was 35: a seller who had never sold anything, never shipped
// anything and had no reviews rendered a 35% trust bar.
//
// Nothing in it asked whether the seller had ever delivered. A seller who
// took payment and vanished scored exactly what an honest one did, and the
// two inputs that did vary — review count and rating — are the easiest
// things on a marketplace to manufacture. The site already has the real
// numbers: seller_trust_score returns completed orders and disputes, and
// against production it reports 0 for the sellers whose cards were showing
// a comfortable 35.
//
// So the card stops inventing one. It shows the rating when there are real
// reviews behind it, and says there are none when there are not. The
// delivery record — completed orders, disputes — stays on the product page,
// where it is fetched from the database rather than assembled from a tier.
// An unknown seller reads as unknown, which is the honest thing for a buyer
// about to part with money to see.
function reviewEvidence(p: DBProduct): { rating: number; count: number } | null {
  const count = p.review_count ?? 0
  if (count < 1) return null
  return { rating: p.rating ?? 0, count }
}

// ─── Converts a real Supabase product row into the UI's Product shape ─────────
// تحويل منتج حقيقي من Supabase إلى الشكل الذي تتوقعه بطاقات الواجهة
function dbProductToProduct(p: DBProduct): Product {
  const idStr = p.id !== undefined && p.id !== null ? String(p.id) : ""
  const numericId = idStr ? (parseInt(idStr.replace(/[^0-9]/g, "").slice(0, 8) || "0", 10) || Date.now()) : Date.now()
  const isEmoji = !!p.image && p.image.length <= 4 && !p.image.startsWith("http")
  return {
    id: numericId,
    name: p.name,
    price: p.price,
    originalPrice: (p.original_price && p.original_price > p.price) ? p.original_price : undefined,
    dealEndsAt: p.deal_ends_at && new Date(p.deal_ends_at).getTime() > Date.now() ? p.deal_ends_at : undefined,
    dealLabel: p.deal_label || undefined,
    currency: "π",
    image: isEmoji ? p.image! : (p.image || "📦"),
    images: p.images ?? undefined,
    videoUrl: p.video_url || undefined,
    rating: p.rating ?? 0,
    reviewCount: p.review_count ?? 0,
    reviews: [],
    trend: "new",
    distance: "—",
    // Was hardcoded true, so every product in the catalogue carried an
    // "Auth" badge. There is no verification field on a product row — I
    // checked the whole shape — so nothing was ever checked. The only real
    // signal here is the account tier, which is assigned rather than
    // claimed, so the badge now follows that and most listings carry none.
    verified: p.seller_account_type === "official",
    blockchainId: idStr ? `PI-${idStr.slice(0, 8).toUpperCase()}` : "PI-PENDING",
    reviewProof: reviewEvidence(p),
    // The breakdown this replaces was theatre: "sales" counted reviews
    // rather than sales, "reliability" was read off the account tier, and
    // "activity" was the constant 70 for every seller in the catalogue. The
    // product page fetches the real record from seller_trust_score; until it
    // arrives there is nothing truthful to show, and null says so.
    trustIndex: null,
    category: p.category || "Other",
    seller: p.seller_name || "Dabia Seller",
    sellerUserId: p.seller_user_id ? String(p.seller_user_id) : undefined,
    sellerCountry: p.seller_country || undefined,
    sellerAccountType: (p.seller_account_type as AccountType) || "standard",
    sellerTrust: 80,
    sold: p.review_count ?? 0,
    liked: false,
    saved: false,
    isSponsored: false,
    location: { city: "Pi Network" },
    viewCount: p.view_count ?? 0,
  }
}

// ─── Time-of-day greeting ──────────────────────────────────────────────────────
function greeting() {
  const h = new Date().getHours()
  if (h < 12) return "Good morning"
  if (h < 17) return "Good afternoon"
  return "Good evening"
}

// ─── زر الرجوع داخل التطبيق ──────────────────────────────────────────────────
// المشكلة الجذرية: صفحات المنتج والنوافذ تُفتح كحالة React فقط بدون إدخال في
// سجل المتصفح، فكان زر الرجوع (في الهاتف/المتصفح) يُخرج المستخدم من التطبيق
// كله. الحل — نمط التطبيقات العالمية: كل طبقة مفتوحة تسجّل إدخالاً في history،
// وزر الرجوع يغلق الطبقة العليا فقط. مستمع popstate واحد على مستوى الوحدة +
// مكدس إغلاقات، فلا تتضارب الطبقات المتداخلة (منتج ← مشاركة ← ...).
type OverlayEntry = { id: number; close: () => void }
const overlayStack: OverlayEntry[] = []
let overlaySeq = 0
let suppressNextPop = false
let overlayListenerInstalled = false
function ensureOverlayListener() {
  if (overlayListenerInstalled || typeof window === "undefined") return
  overlayListenerInstalled = true
  window.addEventListener("popstate", () => {
    if (suppressNextPop) { suppressNextPop = false; return }
    const top = overlayStack.pop()
    if (top) top.close()
  })
}
// Mirror "is any sheet open?" onto the document so plain CSS can react to it.
// Driven off overlayStack rather than a boolean because sheets nest — opening
// checkout over a product page must not clear the flag when checkout closes.
//
// This exists because z-index alone did not hold: the Discover button is a
// root-level fixed element and the product sheet is another, and the button
// kept winning the hit test over the bottom of the sheet — covering the left
// third of "Buy Now with Pi". Rather than keep bidding z-indexes up against
// each other, the button is simply not shown while a sheet is open, which is
// also the right behaviour: an off-platform price-comparison link has no
// business sitting on top of a checkout.
function syncOverlayFlag() {
  if (typeof document === "undefined") return
  const root = document.documentElement
  if (overlayStack.length > 0) root.dataset.overlay = "1"
  else delete root.dataset.overlay
}

function useCloseOnBack(onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    ensureOverlayListener()
    const entry: OverlayEntry = { id: ++overlaySeq, close: () => ref.current() }
    overlayStack.push(entry)
    syncOverlayFlag()
    window.history.pushState({ dabiaOverlay: entry.id }, "")
    // The path this overlay was opened on. An overlay can unmount for two very
    // different reasons and the cleanup has to tell them apart.
    const openedAt = window.location.pathname
    return () => {
      const idx = overlayStack.indexOf(entry)
      if (idx !== -1) {
        overlayStack.splice(idx, 1)
        // أُغلقت الطبقة برمجياً (زر X مثلاً) — نستهلك إدخال history الخاص بها
        // بصمت حتى لا يحتاج المستخدم ضغطة رجوع إضافية لاحقاً.
        //
        // But only when we are still on the path the overlay opened on. If the
        // path changed, this unmount was caused by the user following a link
        // out of the sheet, and history.back() would undo that navigation and
        // drop them right back where they started. That is what happened to
        // every link inside a product sheet: the route changed, the sheet
        // unmounted, and the cleanup immediately cancelled the route change.
        if (window.location.pathname === openedAt) {
          suppressNextPop = true
          window.history.back()
        }
      }
      syncOverlayFlag()
    }
  }, [])
}

// ─── Fetcher & SWR hooks ──────────────────────────────────────────────────────
const fetcher = (url: string) => fetch(url).then(r => { if (!r.ok) throw new Error(r.statusText); return r.json() })

function useTrends(category: string, sort: SortKey) {
  return useSWR<{ ranked: Product[]; totalEvaluated: number }>(
    `dabia-real-products-${category}-${sort}`,
    async () => {
      const real = await getProducts({ category: category === "All" ? undefined : category, limit: 60 })
      let ranked: Product[] = real.map(dbProductToProduct)
      if (sort === "price")  ranked = [...ranked].sort((a, b) => a.price - b.price)
      if (sort === "rating") ranked = [...ranked].sort((a, b) => b.rating - a.rating)
      if (sort === "smart") {
        // ترتيب حيّ بمحرّك التراند الحقيقي (إعجابات/تعليقات/مشاركات/طلبات/تقييمات)
        // + أولوية ظهور فعلية لأصحاب الخطط المدفوعة (ميزة "Priority listing"):
        // official (Official Brand) ثم premium (Pro) يحصلون على دفعة في الترتيب.
        const scores = await getTrendScores()
        const tierBoost = (t?: AccountType) => t === "official" ? 6 : t === "premium" ? 3 : 0
        const scoreOf = (p: Product) => (scores.get(String(p.id))?.trend_score ?? 0) + tierBoost(p.sellerAccountType)
        ranked = [...ranked].sort((a, b) => scoreOf(b) - scoreOf(a))
      }
      return { ranked, totalEvaluated: ranked.length }
    },
    { refreshInterval: 15000 }
  )
}
// الكتالوج صفحةً بعد صفحة للتمرير المتتابع. كل صفحة تُرتَّب وحدها وتُضاف في الأسفل،
// فلا يتحرّك ما يراه المستخدم حين تصل الصفحة التالية.
function useCatalogue(category: string, sort: SortKey, pageSize: number, enabled = true) {
  const { data, error, size, setSize, isLoading, isValidating, mutate: retry } = useSWRInfinite<{ items: Product[]; more: boolean }>(
    (i: number, prev: { more: boolean } | null) =>
      !enabled || (prev && !prev.more) ? null : ["dabia-catalogue", category, sort, pageSize, i],
    async ([, cat, by, n, i]: [string, string, SortKey, number, number]) => {
      const { rows, more } = await getProductsPage({
        category: cat === "All" ? undefined : cat, sort: by === "price" || by === "rating" ? by : "new", offset: i * n, limit: n,
      })
      let items = rows.map(dbProductToProduct)
      if (by === "rating") items = [...items].sort((a, b) => (b.reviewProof?.rating ?? 0) - (a.reviewProof?.rating ?? 0))
      if (by === "smart") {
        const scores = await getTrendScores()
        const tier = (t?: AccountType) => t === "official" ? 6 : t === "premium" ? 3 : 0
        const score = (x: Product) => (scores.get(String(x.id))?.trend_score ?? 0) + tier(x.sellerAccountType)
        items = [...items].sort((a, b) => score(b) - score(a))
      }
      return { items, more }
    },
    { refreshInterval: 60000, revalidateOnFocus: false },
  )
  const items = useMemo(() => mergePages((data ?? []).map(d => d.items)), [data])
  const pages = data?.length ?? 0
  const busy = isLoading || (isValidating && pages < size)
  const hasMore = pages > 0 && !!data![pages - 1]?.more
  const loadMore = useCallback(() => { if (!busy && hasMore) setSize(pages + 1) }, [busy, hasMore, pages, setSize])
  return { items, pages, hasMore, loadMore, busy, isLoading, failed: !!error && !busy, retry }
}

// يطلب الصفحة التالية قبل الوصول إلى النهاية بشاشة تقريباً. `pages` في الاعتماديات
// مقصود: إن لم تملأ الصفحة الجديدة الشاشة، يُعاد الفحص بدل التوقّف.
function LoadMore({ cat, label }: { cat: ReturnType<typeof useCatalogue>; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const { loadMore, hasMore, busy, pages, failed, retry } = cat
  useEffect(() => {
    const el = ref.current
    if (!el || !hasMore || busy || failed) return
    // الحاوية التي تُمرَّر فعلاً: في الرئيسية هي الصفحة نفسها رغم أنّ main يحمل
    // overflow-y-auto، فاعتباره الجذر كان يُحمّل الكتالوج كلّه دفعة واحدة.
    let scroller = el.parentElement
    while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 1)) scroller = scroller.parentElement
    if (scroller === document.documentElement || scroller === document.body) scroller = null
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) loadMore() },
      { root: scroller, rootMargin: "600px 0px" })
    io.observe(el)
    return () => io.disconnect()
  }, [loadMore, hasMore, busy, pages, failed])
  if (failed) return (
    <div className="flex items-center justify-center gap-3 py-4 text-[12px] text-muted-foreground" role="alert">
      <span>Could not load products.</span>
      <button onClick={() => retry()} className="rounded-lg border border-border px-3 py-1.5 font-bold text-foreground">Try Again</button>
    </div>
  )
  if (!hasMore) return null
  return <div ref={ref} className="flex h-12 items-center justify-center" aria-label={label}>{busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}</div>
}
// تم استبدال useAuctions/useGroupShop الوهمية (API ثابت في الذاكرة) بنظام
// مزادات/صفقات جماعية حقيقي عبر Supabase — راجع RealAuctionCard/RealGroupDealCard أدناه
function useAlerts(userId?: string) {
  return useSWR<{ notifications: RealNotif[] }>(
    userId ? `dabia-real-notifs-${userId}` : null,
    async () => {
      if (!userId) return { notifications: [] }
      const notifications = await getRealNotifications(userId)
      return { notifications }
    },
    { refreshInterval: 60000, revalidateOnFocus: false }
  )
}
// A null SWR key means "do not fetch". Without the guard a signed-out visitor
// requested `?userId=` on every render and the route answered 400 every time.
function useSubscription(userId: string) {
  return useSWR<{ subscription: Subscription | null }>(
    userId ? `/api/dabia/subscriptions?userId=${encodeURIComponent(userId)}` : null,
    fetcher,
  )
}
function useRealStats() {
  const [stats, setStats] = useState<RealPlatformStats | null>(null)
  useEffect(() => {
    let active = true
    const load = () => getRealPlatformStats().then(s => { if (active) setStats(s) })
    load()
    const i = setInterval(load, 30000)
    return () => { active = false; clearInterval(i) }
  }, [])
  return stats
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmtPi  = (n: number) => `${n.toLocaleString()}π`

// A product's `image` is either an uploaded URL or a single emoji standing in
// for one. Handing an emoji to <img src> makes the browser request it as a
// relative path — six 404s on the home page alone — and the onError handler
// then hides the element, so the card renders as an empty grey square. Render
// the emoji as text instead, which is what it was always meant to be.
// "Home" وحدها تُترجم «الرئيسية» مثل زرّ التنقّل؛ الفئة تعني المنزل.
const categoryLabel = (c: string): string => c === "Home" ? "Home & Living" : c

const isImageUrl = (src: string | undefined | null): boolean =>
  !!src && (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("/") || src.startsWith("data:"))

// A stable hue per product, so a given listing always draws the same plate and
// the grid stays recognisable between visits. Plain FNV-style string hash.
function hueFrom(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % 360
}

function ProductMedia({
  src, alt, className = "", emojiClassName = "text-5xl", eager = false,
}: {
  src?: string | null; alt: string; className?: string; emojiClassName?: string; eager?: boolean
}) {
  if (isImageUrl(src)) {
    return (
      <img
        src={src as string} alt={alt} className={className}
        loading={eager ? "eager" : "lazy"} decoding="async"
        onError={e => { (e.target as HTMLImageElement).style.opacity = "0" }}
      />
    )
  }

  // No photo yet, so draw a plate rather than leave a grey hole. Hue varies per
  // product for recognisability, but saturation and lightness stay clamped so
  // the grid reads as one surface instead of a bag of sweets.
  //
  // Lightness comes from --plate-* rather than literals. Those literals were
  // dark values, which meant that in light mode every listing without a photo
  // punched a near-black rectangle into a white page — the worst thing about
  // light mode, and invisible to anyone only ever looking at the dark theme.
  const hue = hueFrom(alt || "dabia")
  const step = (deltaHue: number, l: string) =>
    `hsl(${(hue + deltaHue) % 360} var(--plate-s) var(${l}))`
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden select-none"
      style={{
        background: `radial-gradient(120% 100% at 30% 0%, ${step(0, "--plate-l1")} 0%, ${step(18, "--plate-l2")} 55%, ${step(30, "--plate-l3")} 100%)`,
      }}
    >
      {/* Soft key light, so the plate has depth instead of reading as flat fill */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-1/4 left-1/4 h-2/3 w-2/3 rounded-full blur-2xl"
        style={{ background: `rgb(var(--plate-key) / var(--plate-key-a))` }}
      />
      <span
        role="img" aria-label={alt}
        className={`relative ${emojiClassName}`}
        style={{ filter: "drop-shadow(0 6px 14px hsl(var(--foreground) / 0.28))" }}
      >
        {src || "📦"}
      </span>
    </div>
  )
}
const fmtNum = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n)
const HIGH_VALUE = 500

// ─── المزاد والشراء الجماعي — موقوفان مؤقتاً ────────────────────────────────
// Live auctions and group deals are built — the cards, the bidding sheet, the
// realtime subscription and the create flow are all here — but switched off.
//
// Two things have to land before they can be turned on:
//   1. The four tables they need do not exist. db/auctions-and-group-deals.sql
//      creates them, read-only.
//   2. The client writes to those tables directly: placeBid updates
//      auctions.current_bid from the browser. Opening the write policies that
//      would make that work would let anyone bid as anybody or set a price to
//      whatever they liked. They need a server route of the same shape as
//      app/api/dabia/products/route.ts first.
//
// Until both are done this stays false, the sections say so plainly rather
// than showing an empty list that looks like nobody is selling, and nothing
// is fetched. Flip it to true once the route exists and the SQL has run.
const LIVE_TRADING_ENABLED = false

// ─── شبكة المنتجات ──────────────────────────────────────────────────────────
// ستة منتجات في الصفّ على كل الشاشات، والباقي بالتمرير. سبعة لا تترك على الهاتف
// عرضاً يكفي لاسم وسعر مقروءين تحت الصورة. 96 = 16 صفّاً كاملاً.
const HOME_COLS = 6
const HOME_PAGE = HOME_COLS * 16
// داخل صفحة المنتج: أربع في الصفّ.
const RELATED_PAGE = 4 * 8

// Panel shown in place of a feature that is built but switched off. Says so
// outright: an empty list reads as "nobody is selling here", which is a worse
// thing for a shop to say than "this is not open yet".
function PausedFeature({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-secondary/40 p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
          <Icon className="h-4.5 w-4.5 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] font-black">{title}</p>
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-400">
              Coming soon
            </span>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{body}</p>
        </div>
      </div>
    </div>
  )
}

function timeLeft(iso: string) {
  const ms = new Date(iso).getTime() - Date.now()
  if (ms <= 0) return "Ended"
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

// ملاحظة مهمة: هذه الدالة كانت سابقاً تُضيف "تجاراً منافسين" مُصنَّعين بالكامل
// (أسماء وأسعار وتقييمات وهمية) لمحاكاة ميزة "مقارنة أسعار" — وهذا يُضلّل
// المشتري بإيهامه بوجود بائعين حقيقيين آخرين لا وجود لهم فعلاً. أُزيلت هذه
// البيانات المصنَّعة؛ تُعرض الآن فقط بيانات البائع الحقيقي لهذا المنتج.
// ميزة "بائعون/منتجات مشابهة حقيقية" تحتاج بناءً منفصلاً يعتمد على بيانات
// فعلية من جدول المنتجات (مطابقة بالاسم/التصنيف)، وهي مطلوبة منك سابقاً
// ولم تُبنَ بعد — راجع HANDOFF_SUMMARY.
function getMerchantOffers(p: Product): MerchantOffer[] {
  return [
    { merchantName: p.seller, accountType: (p.sellerAccountType ?? "standard") as AccountType, price: p.price, currency: "π", inStock: true, deliveryDays: 3, isOfficial: p.sellerAccountType === "official", verified: p.verified, rating: null, soldCount: p.sold },
  ]
}

// ─── Account badge ────────────────────────────────────────────────────────────
const AccountBadge = memo(function AccountBadge({ type, size = "md" }: { type?: AccountType; size?: "sm" | "md" }) {
  if (!type || type === "standard") return null
  const sm = size === "sm"
  if (type === "official") return (
    <span className={`inline-flex items-center gap-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-400/25 font-bold ${sm ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"}`}>
      <Building className={sm ? "h-2 w-2" : "h-3 w-3"} />Official Brand
    </span>
  )
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full bg-amber-400/15 text-amber-400 border border-amber-400/25 font-bold ${sm ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"}`}>
      <Crown className={sm ? "h-2 w-2" : "h-3 w-3"} />Premium
    </span>
  )
})


// ─── Google Translate Icon ─────────────────────────────────────────────────────
function GoogleTranslateIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12.87 15.07l-2.54-2.51.03-.03A17.52 17.52 0 0014.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z" fill="currentColor"/>
    </svg>
  )
}

// ─── Language Modal ────────────────────────────────────────────────────────────
function LanguageModal({ onClose, lang, setLang, translating }: {
  onClose: () => void; lang: string; setLang: (l: string) => void; translating: boolean
}) {
  useCloseOnBack(onClose)
  const [search, setSearch] = useState("")
  const filtered = LANGUAGES.filter(l =>
    l.name.toLowerCase().includes(search.toLowerCase()) ||
    l.code.toLowerCase().includes(search.toLowerCase())
  )
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-slide-up">
      <header className="sticky top-0 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95">
          <X className="h-4 w-4" />
        </button>
        <p className="text-sm font-black flex-1">Language / اللغة</p>
        {translating && <span className="text-[11px] text-amber-400 animate-pulse">Translating…</span>}
      </header>
      <div className="px-4 py-2 border-b border-border">
        <input type="text" value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search language..." autoFocus
          className="w-full rounded-xl input-field px-3 py-2 text-[13px]" />
      </div>
      <div className="flex-1 overflow-y-auto">
        {filtered.map(l => (
          <button key={l.code} onClick={() => { setLang(l.code); onClose() }}
            className={`flex w-full items-center gap-3 px-4 py-3 border-b border-border/30 transition-colors ${lang === l.code ? "bg-amber-400/10" : "hover:bg-secondary"}`}>
            <span className="text-2xl">{l.flag}</span>
            <div className="flex-1 text-left">
              <p className="text-[13px] font-semibold">{l.name}</p>
              <p className="text-[10px] text-muted-foreground">{l.code.toUpperCase()}</p>
            </div>
            {lang === l.code && <span className="text-amber-400 font-bold">✓</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
const SkeletonCard = memo(function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border/40 bg-card" aria-hidden>
      <div className="aspect-[3/4] skeleton-shimmer" />
      <div className="space-y-2 p-2.5">
        <div className="h-3 w-3/4 rounded-full skeleton-shimmer" />
        <div className="h-3 w-1/2 rounded-full skeleton-shimmer" />
        <div className="mt-2 h-8 w-full rounded-xl skeleton-shimmer" />
      </div>
    </div>
  )
})

// ─── Product card ─────────────────────────────────────────────────────────────
// بطاقة شبكة الرئيسية: صورة وتحتها الاسم والسعر والتقييم إن وُجد. الضغط يفتح بقيّة التفاصيل.
const ProductThumb = memo(function ProductThumb({ product: p, onOpen }: { product: Product; onOpen: (p: Product) => void }) {
  const off = p.originalPrice ? Math.round((1 - p.price / p.originalPrice) * 100) : 0
  return (
    <button type="button" onClick={() => onOpen(p)} aria-label={`${p.name}, ${fmtPi(p.price)}`}
      className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-start transition-transform active:scale-95 lg:rounded-xl">
      <div className="relative aspect-square w-full overflow-hidden bg-secondary/30">
        <ProductMedia src={p.image} alt="" className="h-full w-full object-cover" emojiClassName="text-xl lg:text-4xl" />
        {off > 0 && <span className="absolute start-0.5 top-0.5 rounded bg-emerald-700 px-1 text-[9px] font-black text-white">-{off}%</span>}
      </div>
      {/* السعر في أسفل البطاقة دائماً، فتتحاذى الأسعار في الصفّ مهما اختلف طول الاسم. */}
      <div className="flex w-full flex-1 flex-col px-0.5 py-1 lg:p-2">
        <p dir="auto" className="line-clamp-3 break-words text-[9.5px] font-semibold leading-[1.35] rtl:text-right lg:text-[12px]">{p.name}</p>
        {p.reviewProof && <p className="flex items-center gap-0.5 text-[9px] font-bold text-muted-foreground lg:text-[11px]"><Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" aria-hidden />{p.reviewProof.rating}</p>}
        <p className="mt-auto truncate pt-0.5 text-[11px] font-black text-amber-400 lg:text-[13px]">{fmtPi(p.price)}</p>
      </div>
    </button>
  )
})

const ProductCard = memo(function ProductCard({ product: p, onOpen, currentUser }: { product: Product; onOpen: (p: Product) => void; currentUser?: DBUser | null }) {
  const isOfficial = p.sellerAccountType === "official"
  const isPremium  = p.sellerAccountType === "premium"
  const discount   = p.originalPrice ? Math.round((1 - p.price / p.originalPrice) * 100) : 0

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-card cursor-pointer active:scale-[0.97] transition-all duration-150 ${isOfficial ? "border-blue-400/30 ring-1 ring-blue-400/10" : isPremium ? "border-amber-400/25" : "border-border/50"}`}
      onClick={() => onOpen(p)}
      role="button" tabIndex={0}
      onKeyDown={e => e.key === "Enter" && onOpen(p)}
      aria-label={`${p.name}, ${fmtPi(p.price)}`}
    >
      {/* Image — square, not the 3/4 portrait it was.
          3/4 is a clothing-catalogue ratio and this catalogue is mostly not
          clothing: a power bank and a coffee maker in a tall frame are a
          small object with empty space above and below. It also cost a
          quarter of the vertical room, which works against the denser grid
          these cards are laid out in. Square is what mixed-category
          marketplaces use, and it fits more rows on the same screen. */}
      <div className="relative overflow-hidden bg-secondary/30 aspect-square">
        <ProductMedia src={p.image} alt={p.name}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          emojiClassName="text-5xl transition-transform duration-300 group-hover:scale-105" />

        {/* Official overlay ring */}
        {isOfficial && <div className="absolute inset-0 ring-2 ring-inset ring-blue-400/20 rounded-2xl pointer-events-none" aria-hidden />}

        {/* Top-left: auth + official */}
        <div className="absolute left-1.5 top-1.5 flex flex-col gap-1">
          {p.verified && (
            <span className="chip-scrim flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">
              <BadgeCheck className="h-2.5 w-2.5" />Auth
            </span>
          )}
          {isOfficial && (
            <span className="flex items-center gap-0.5 rounded-full bg-blue-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur-sm">
              <Building className="h-2.5 w-2.5" />Official
            </span>
          )}
        </div>

        {/* Top-right: trend indicator only (أزرار الإعجاب/الحفظ/المشاركة انتقلت
            إلى داخل صفحة المنتج لتفادي التشويش البصري على الشبكة) */}
        <div className="absolute right-1.5 top-1.5 flex flex-col items-end gap-1">
          {p.trend === "hot" && (
            <span className="chip-scrim flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px]">
              <Flame className="h-2.5 w-2.5 text-red-400" />
            </span>
          )}
          {p.trend === "up" && (
            <span className="chip-scrim flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px]">
              <TrendingUp className="h-2.5 w-2.5 text-emerald-400" />
            </span>
          )}
          {p.trend === "new" && (
            <span className="chip-scrim flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px]">
              <Sparkles className="h-2.5 w-2.5 text-blue-400" />
            </span>
          )}
        </div>

        {/* Bottom: discount + badge */}
        <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-end justify-between">
          {discount >= 5 && (
            <span className="rounded-full bg-red-500/90 px-1.5 py-0.5 text-[9px] font-black text-white backdrop-blur-sm">
              -{discount}%
            </span>
          )}
          {p.badge === "bestseller" && (
            <span className="ml-auto rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[9px] font-bold text-black capitalize">
              {p.badge}
            </span>
          )}
        </div>
      </div>

      {/* Info */}
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        {(isOfficial || isPremium) && <AccountBadge type={p.sellerAccountType} size="sm" />}

        <p className="line-clamp-2 text-[10px] font-semibold leading-tight sm:text-[11px]">{p.name}</p>

        {/* The star line that stood here printed p.rating unconditionally,
            so once the honest review line went in beneath it the card read
            "★ 4.6" and "No reviews yet" together — which is how I found that
            the rating field carries values with no reviews behind them. One
            line now, and only when real reviews back it. */}
        <div className="flex items-center justify-between">
          {p.sellerCountry && (
            <span className="text-[11px]" title={p.sellerCountry}>{getCountryFlag(p.sellerCountry)}</span>
          )}
        </div>

        {/* Real reviews, or a plain statement that there are none. A bar
            that reads 35% for a seller with no sales is worse than no bar:
            it turns "unknown" into a number that looks reassuring. */}
        {p.reviewProof ? (
          <div className="flex items-center gap-1 text-[9px]">
            <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-400" />
            <span className="font-bold text-foreground">{p.reviewProof.rating.toFixed(1)}</span>
            <span className="text-muted-foreground">
              {`(${p.reviewProof.count} ${p.reviewProof.count === 1 ? "review" : "reviews"})`}
            </span>
          </div>
        ) : (
          <div className="text-[9px] text-muted-foreground">No reviews yet</div>
        )}

        <div className="mt-auto flex items-baseline gap-1">
          <span className="text-xs font-black text-amber-400 sm:text-sm">{fmtPi(p.price)}</span>
          {p.originalPrice && (
            <span className="text-[9px] text-muted-foreground line-through">{fmtPi(p.originalPrice)}</span>
          )}
        </div>
      </div>
    </article>
  )
})

// ─── Price gateway ────────────────────────────────────────────────────────────
const PriceGateway = memo(function PriceGateway({ product: p, selectedOffer, onSelect }: { product: Product; selectedOffer: MerchantOffer | null; onSelect: (o: MerchantOffer) => void }) {
  const offers  = useMemo(() => getMerchantOffers(p), [p])
  const best    = offers[0]
  const savings = offers[offers.length - 1].price - best.price

  return (
    <div className="space-y-3">
      {/* Summary bar */}
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400/15 shrink-0">
          <Store className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="flex-1 min-w-0">
          {/* "Best price across Pi Network · 1 verified merchants compared"
              was three problems in two lines: a superlative drawn from a
              sample of one, a verification nothing performs, and a plural
              on the number 1. A single seller is stated as a single seller. */}
          <p className="text-[11px] font-bold text-emerald-400">
            {offers.length > 1 ? "Lowest of the offers listed here" : "The only seller listing this"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {offers.length > 1
              ? `${offers.length} sellers compared`
              : "No other seller has listed it yet, so there is nothing to compare against"}
          </p>
        </div>
        {savings > 0 && (
          <span className="shrink-0 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black text-emerald-400 border border-emerald-400/20">
            Save {fmtPi(savings)}
          </span>
        )}
      </div>

      {/* Merchant rows */}
      <div className="space-y-2">
        {offers.map((offer, idx) => {
          const isSelected = selectedOffer ? selectedOffer.merchantName === offer.merchantName : idx === 0
          return (
            <button key={offer.merchantName} onClick={() => onSelect(offer)}
              className={`w-full text-left rounded-2xl border p-3 transition-all ${isSelected ? "border-amber-400/40 bg-amber-400/5" : "border-border bg-card hover:bg-secondary/30"}`}>
              <div className="flex items-center gap-3">
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${idx === 0 ? "bg-emerald-400 text-black" : "bg-secondary text-muted-foreground"}`}>
                  {idx + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[12px] font-semibold">{offer.merchantName}</span>
                    {offer.isOfficial && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[9px] font-bold text-blue-400 border border-blue-400/20">
                        <Building className="h-2 w-2" />Official
                      </span>
                    )}
                    {!offer.isOfficial && offer.accountType === "premium" && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold text-amber-400 border border-amber-400/20">
                        <Crown className="h-2 w-2" />Premium
                      </span>
                    )}
                    {offer.verified && <BadgeCheck className="h-3 w-3 text-emerald-400 shrink-0" />}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-[10px] text-muted-foreground">
                    {/* Was "{rating} stars", computed as sellerTrust / 20
                        from a sellerTrust that is the constant 80 — so every
                        merchant in the catalogue read "4 stars", measured
                        from nothing. Omitted until there is a real one. */}
                    {offer.rating !== null && <><span>{offer.rating} stars</span><span>·</span></>}
                    <span>{`${offer.deliveryDays}-day delivery`}</span>
                    <span>·</span>
                    <span>{fmtNum(offer.soldCount)} sold</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-sm font-black ${idx === 0 ? "text-emerald-400" : "text-foreground"}`}>{fmtPi(offer.price)}</p>
                  {/* "Best price" on the only row is a superlative over a
                      set of one. It is a comparison, so it needs something
                      to compare with. */}
                  {idx === 0
                    ? (offers.length > 1
                        ? <p className="text-[9px] font-bold text-emerald-400">Lowest here</p>
                        : null)
                    : <p className="text-[9px] text-muted-foreground">+{fmtPi(offer.price - best.price)}</p>
                  }
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Authenticity notice */}
      <div className="flex items-start gap-2 rounded-xl border border-border bg-secondary/20 px-3 py-2.5">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Whichever offer you pick, the payment is held until you confirm the item arrived. If it never does, the money comes back to you.
        </p>
      </div>
    </div>
  )
})

// ─── Product detail sheet ─────────────────────────────────────────────────────
interface CheckoutData {
  quantity: number
  recipient_name: string
  recipient_phone: string
  ship_country: string
  ship_city: string
  ship_address: string
  ship_postal: string
}

// منتجات الفئة نفسها أوّلاً ثم بقيّة المعروض، أربعة في كل صفّ، بتمرير متتابع.
function RelatedGrid({ items, onOpen }: { items: Product[]; onOpen: (p: Product) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {items.map(sp => (
        <button key={sp.id} type="button" onClick={() => onOpen(sp)} aria-label={`${sp.name}, ${fmtPi(sp.price)}`}
          className="min-w-0 overflow-hidden rounded-xl border border-border bg-card text-start transition-transform active:scale-95">
          <div className="aspect-square overflow-hidden bg-secondary">
            <ProductMedia src={sp.image} alt={sp.name} className="h-full w-full object-cover" emojiClassName="text-2xl" />
          </div>
          <div className="p-1.5">
            <p dir="auto" className="line-clamp-2 min-h-[2.7em] text-[10px] font-semibold leading-[1.35] rtl:text-right">{sp.name}</p>
            <p className="text-[11px] font-black text-amber-400">{fmtPi(sp.price)}</p>
          </div>
        </button>
      ))}
    </div>
  )
}
function RelatedProducts({ product: p, onOpen }: { product: Product; onOpen: (p: Product) => void }) {
  const same = useCatalogue(p.category, "smart", RELATED_PAGE)
  // لا تُطلب البقيّة إلا بعد اكتمال المشابه، حتى لا تظهر تحته ثم يدفعها.
  const sameDone = same.pages > 0 && !same.hasMore
  const rest = useCatalogue("All", "smart", RELATED_PAGE, sameDone)
  const similar = same.items.filter(x => x.id !== p.id)
  const others  = rest.items.filter(x => x.id !== p.id && x.category !== p.category)
  return (
    <>
      {similar.length > 0 && (
        <section className="space-y-2.5 pt-1">
          <h2 className="text-xs font-bold flex items-center gap-2"><LayoutGrid className="h-3.5 w-3.5 text-amber-400" />Similar Products</h2>
          <RelatedGrid items={similar} onOpen={onOpen} />
        </section>
      )}
      <LoadMore cat={same} label="Loading more products" />
      {others.length > 0 && (
        <section className="space-y-2.5 pt-1">
          <h2 className="text-xs font-bold flex items-center gap-2"><Package className="h-3.5 w-3.5 text-amber-400" />More Products</h2>
          <RelatedGrid items={others} onOpen={onOpen} />
        </section>
      )}
      {sameDone && <LoadMore cat={rest} label="Loading more products" />}
    </>
  )
}

const ProductDetail = memo(function ProductDetail({ product: p, onClose }: { product: Product; onClose: () => void }) {
  useCloseOnBack(onClose) // زر الرجوع يغلق صفحة المنتج بدل الخروج من التطبيق
  const [detailTab, setDetailTab]     = useState<"compare" | "overview" | "reviews">("compare")
  // منتجات مشابهة من نفس الفئة — فتحها يعرض تفاصيلها فوق الحالية (والرجوع يعيدك)
  const [similarSelected, setSimilarSelected] = useState<Product | null>(null)
  const [selectedOffer, setSelectedOffer] = useState<MerchantOffer | null>(null)
  const media = useMemo(() => gallery(p.image, p.images, p.videoUrl), [p.image, p.images, p.videoUrl])
  const [done, setDone]               = useState(false)
  const [paying, setPaying]           = useState(false)
  const [paymentError, setPaymentError] = useState("")
  const { user: buyerUser } = useUserAuth()
  const [showShareModal, setShowShareModal] = useState(false)
  // درجة ثقة البائع الحقيقية (من تقييمات/طلبات/نزاعات فعلية)
  const [sellerTrust, setSellerTrust] = useState<Awaited<ReturnType<typeof getSellerTrust>>>(null)
  useEffect(() => { if (p.sellerUserId) getSellerTrust(p.sellerUserId).then(setSellerTrust) }, [p.sellerUserId])
  // تسجيل مشاهدة المنتج مرة واحدة عند الفتح (تحليلات البائع)
  useEffect(() => { recordProductView(String(p.id)) }, [p.id])

  // إعجاب/حفظ حقيقيان — انتقلا إلى صفحة المنتج (لا يظهران على البطاقة لتفادي التشويش)
  const [dSaved, setDSaved] = useState(false)
  useEffect(() => {
    if (buyerUser?.id) {
      isProductSaved(buyerUser.id, String(p.id)).then(setDSaved)
    }
  }, [buyerUser?.id, p.id])
  const toggleDSave = async () => { if (!buyerUser?.id) return; setDSaved(v => !v); const { saved } = await toggleSaveProduct(buyerUser.id, String(p.id)); setDSaved(saved) }

  // ── تقييمات حقيقية من القاعدة (تُحمَّل عند فتح تبويب Reviews) ──────────────
  const [reviews, setReviews]         = useState<DBReview[]>([])
  const [reviewsLoaded, setReviewsLoaded] = useState(false)
  const [myRating, setMyRating]       = useState(0)
  const [myReviewText, setMyReviewText] = useState("")
  const [savingReview, setSavingReview] = useState(false)
  const [reviewSaved, setReviewSaved]   = useState(false)
  const loadReviews = useCallback(async () => {
    const list = await getProductReviews(String(p.id))
    setReviews(list)
    setReviewsLoaded(true)
    if (buyerUser?.id) {
      const mine = list.find(r => String(r.user_id) === String(buyerUser.id))
      if (mine) { setMyRating(mine.rating); setMyReviewText(mine.body || "") }
    }
  }, [p.id, buyerUser?.id])
  useEffect(() => { if (detailTab === "reviews" && !reviewsLoaded) loadReviews() }, [detailTab, reviewsLoaded, loadReviews])

  const submitReview = useCallback(async () => {
    if (!buyerUser?.id || myRating < 1) return
    setSavingReview(true)
    const { review } = await addOrUpdateReview(String(p.id), buyerUser.id, buyerUser.username, myRating, myReviewText.trim() || undefined)
    setSavingReview(false)
    if (review) { setReviewSaved(true); setTimeout(() => setReviewSaved(false), 1800); loadReviews() }
  }, [buyerUser, p.id, myRating, myReviewText, loadReviews])

  const avgRating = reviews.length ? +(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : p.rating

  const offers      = useMemo(() => getMerchantOffers(p), [p])
  const activeOffer = selectedOffer ?? offers[0]
  const isHighValue = activeOffer.price >= HIGH_VALUE
  const isOfficial  = p.sellerAccountType === "official"
  // نستخدم الدرجة الحقيقية إن توفّرت (وللبائع سجلّ فعلي)، وإلا التقديري
  // Real record or nothing. The fallback this replaces produced a number
  // for a seller with no sales, no reviews and no history, which is the one
  // case where a buyer most needs to be told there is nothing to go on.
  const hasRecord   = !!sellerTrust && (sellerTrust.reviews_count > 0 || sellerTrust.completed_orders > 0)
  const trustTotal  = hasRecord ? sellerTrust!.score : null

  // ── نافذة إتمام الطلب (Checkout) — تُجمع فيها الكمية وبيانات الشحن قبل الدفع ──
  const [showCheckout, setShowCheckout] = useState(false)
  const [placedOrder, setPlacedOrder]   = useState<DBOrder | null>(null)

  // ─── دفع حقيقي عبر Pi Network — لا محاكاة. يستقبل بيانات الطلب من Checkout ──
  const handleBuyWithPi = useCallback(async (co: CheckoutData) => {
    if (!buyerUser) { setPaymentError("Please sign in to buy"); return }
    setPaying(true); setPaymentError("")
    const total = +(activeOffer.price * co.quantity).toFixed(4)

    // ── بعد اكتمال الدفع: إنشاء الطلب ────────────────────────────────────
    // The server re-derives the price, the seller and the product from its own
    // tables and verifies the payment against Pi, so the fields below that
    // describe the purchase are hints for optimistic rendering, not inputs it
    // trusts. pi_payment_id is the one that matters: without it the server
    // refuses to create the order at all.
    const finalize = async (piPaymentId: string, piTxId?: string) => {
      // Pi already has the money by the time this runs, so a transient failure
      // here is the difference between a buyer with an order and a buyer with
      // a reference number. Most of what fails here fails once — a dropped
      // request, a cold lambda, a rate gate that clears in a second — so it is
      // worth two more tries before telling them it did not work.
      //
      // Retrying is safe because the orders route rejects a duplicate
      // pi_payment_id (unique index, handled as 23505), so a retry after a
      // response that was lost in transit cannot create a second order.
      const attempt = async <T,>(fn: () => Promise<T>): Promise<T> => {
        let last: unknown
        for (let i = 0; i < 3; i++) {
          try { return await fn() } catch (err) {
            last = err
            // "already been used for another order" is the server refusing a
            // duplicate pi_payment_id — which on a retry means the previous
            // attempt actually succeeded and only its response was lost.
            // Retrying that is pointless and showing it as an error would tell
            // the buyer their order failed when it exists. Stop and let the
            // caller recover it.
            if (i > 0 && /already been used/i.test(String((err as Error)?.message ?? ""))) break
            if (i < 2) await new Promise(r => setTimeout(r, 900 * (i + 1)))
          }
        }
        throw last
      }
      try {
        const order = await attempt(() => createOrder({
          user_id:        buyerUser.id!,
          product_id:     String(p.id),
          product_name:   p.name,
          product_image:  p.image,
          seller_user_id: p.sellerUserId,
          seller_name:    p.seller,
          quantity:       co.quantity,
          unit_price:     activeOffer.price,
          total_price:    total,
          recipient_name:  co.recipient_name,
          recipient_phone: co.recipient_phone,
          ship_country:    co.ship_country,
          ship_city:       co.ship_city,
          ship_address:    co.ship_address,
          ship_postal:     co.ship_postal,
          shipping_address: `${co.recipient_name}, ${co.ship_address}, ${co.ship_city}, ${co.ship_country}${co.ship_postal ? " " + co.ship_postal : ""} — ${co.recipient_phone}`,
          pi_payment_id:  piPaymentId,
          pi_tx_id:       piTxId,
        }))
        if (!order) throw new Error("The order was not created")

        await addWalletTransaction({
          user_id:     buyerUser.id!,
          type:        "payment",
          amount:       total,
          description: `Purchase: ${p.name}${co.quantity > 1 ? ` ×${co.quantity}` : ""}`,
          pi_tx_id:    piTxId,
          status:      "completed",
        }).catch(() => {})   // a missing ledger line is cosmetic; the order is not

        setPlacedOrder(order)
        setShowCheckout(false)
        setDone(true)
      } catch (e) {
        // A duplicate means the order is already there from an attempt whose
        // response we lost. Find it and show the success screen it earned,
        // rather than an error for something that worked.
        if (/already been used/i.test(String((e as Error)?.message ?? ""))) {
          try {
            const mine = await getOrdersByBuyer(String(buyerUser.id))
            const found = mine.find(o => o.pi_payment_id === piPaymentId)
            if (found) {
              setPlacedOrder(found)
              setShowCheckout(false)
              setDone(true)
              setPaying(false)
              return
            }
          } catch { /* سقط إلى الرسالة أدناه */ }
        }

        // This used to swallow the error and show the success screen anyway.
        // The buyer had paid, had no order, and had been told it worked —
        // the worst of the three possible outcomes. Show what happened and
        // give them the payment reference to quote.
        setPaymentError(
          `Your Pi payment went through, but the order could not be recorded. ` +
          `Nothing is lost — quote this reference to support: ${piPaymentId}. ` +
          (e instanceof Error ? e.message : ""),
        )
      } finally {
        setPaying(false)
      }
    }

    const hasPi = typeof window !== "undefined" && !!window.Pi
    if (!hasPi) {
      setPaymentError("Pi payment requires Pi Browser. Open this app inside Pi Browser to pay.")
      setPaying(false)
      return
    }

    // Pre-authenticate with Pi to get an access token for Pi-only users
    let piAccessToken: string | null = null
    try {
      const piAuth = await window.Pi!.authenticate(["payments", "username"], () => {})
      piAccessToken = piAuth?.accessToken ?? null
      // مشاركة الرمز مع مساعد مصادقة الطلبات حتى لا يتكرر استدعاء Pi عند إنشاء الطلب
      try { setPiAccessToken(piAccessToken) } catch {}
    } catch {}

    const buildPayHeaders = async (): Promise<Record<string, string>> => {
      const headers: Record<string, string> = { "Content-Type": "application/json" }
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`
      else if (piAccessToken) headers["X-Pi-Token"] = piAccessToken
      return headers
    }

    try {
      window.Pi!.createPayment(
        {
          amount: total,
          memo: `Dabia purchase: ${p.name}`,
          metadata: { productId: p.id, productName: p.name, buyerId: buyerUser.id, quantity: co.quantity },
        },
        {
          onReadyForServerApproval: async (paymentId: string) => {
            try {
              await fetch("/api/dabia/payments", {
                method: "POST",
                headers: await buildPayHeaders(),
                body: JSON.stringify({ action: "approve", paymentId }),
              })
            } catch {}
          },
          onReadyForServerCompletion: async (paymentId: string, txid: string) => {
            // The order is only created once Pi agrees the payment is complete.
            // This used to run finalize() whatever happened here, including
            // after a completion the server refused.
            try {
              const res = await fetch("/api/dabia/payments", {
                method: "POST",
                headers: await buildPayHeaders(),
                body: JSON.stringify({ action: "complete", paymentId, txid }),
              })
              const out = await res.json().catch(() => null)
              if (!res.ok || out?.ok === false) {
                setPaying(false)
                setPaymentError(out?.error || "Pi could not confirm this payment. You have not been charged for an order.")
                return
              }
            } catch {
              setPaying(false)
              setPaymentError("Lost connection while confirming the payment. Check your orders before paying again.")
              return
            }
            await finalize(paymentId, txid)
          },
          onCancel: () => { setPaying(false); setPaymentError("Payment cancelled") },
          onError:  (err: any) => { setPaying(false); setPaymentError(err?.message || "Payment failed") },
        }
      )
    } catch (e) {
      setPaying(false)
      setPaymentError(e instanceof Error ? e.message : "Payment failed")
    }
  }, [buyerUser, activeOffer, p])

  // Card checkout was removed, not hidden. Pi's Mainnet Listing Requirements
  // state that "All transactions must be conducted in Pi, with no support for
  // non-Pi Tokens or fiat currencies" — an unconditional rule, so a fiat rail
  // that merely sits behind a surface check is still a fiat rail in the
  // codebase. Dabia settles in Pi, everywhere.

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background animate-slide-up overflow-hidden">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-border px-4 py-3 pt-safe shrink-0">
        <button onClick={onClose} className="rounded-xl border border-border p-2 hover:bg-secondary transition-colors" aria-label="Back">
          <X className="h-4 w-4" />
        </button>
        <p className="flex-1 truncate text-sm font-bold">{p.name}</p>
        <div className="flex items-center gap-1.5">
          {isOfficial && (
            <span className="flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold text-blue-400 border border-blue-400/20">
              <Building className="h-2.5 w-2.5" />Official
            </span>
          )}
          {p.verified && <BadgeCheck className="h-5 w-5 text-emerald-400" />}
          <button onClick={toggleDSave} className={`flex h-8 w-8 items-center justify-center rounded-xl border border-border transition-colors ${dSaved ? "bg-amber-400/10 border-amber-400/30" : "hover:bg-secondary"}`} title="Save" aria-label="Save">
            <Bookmark className={`h-3.5 w-3.5 ${dSaved ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
          </button>
          <button onClick={() => setShowShareModal(true)} className="flex h-8 w-8 items-center justify-center rounded-xl border border-border hover:bg-secondary transition-colors" title="Share" aria-label="Share">
            <Share2 className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </div>
      </header>

      {showShareModal && (
        <ShareModal url={buildProductShareUrl(String(p.id))} title={`Check out "${p.name}" on Dabia — ${p.price}π`} onClose={() => setShowShareModal(false)}
          shareToSocial={buyerUser ? { product: { id: String(p.id), name: p.name, price: p.price, image: p.image }, user: buyerUser } : undefined} />
      )}

      <div className="flex-1 overflow-y-auto">
        {/* Hero image */}
        <ProductGallery key={p.id} items={media} name={p.name}
          fallback={<ProductMedia src={p.image} alt={p.name} eager className="h-full w-full object-cover" emojiClassName="text-7xl" />}>
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
          {/* Top badges */}
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            {p.trend === "hot" && <span className="flex items-center gap-1 rounded-full bg-red-500/90 px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-sm"><Flame className="h-2.5 w-2.5" />Hot</span>}
            {p.trend === "up"  && <span className="flex items-center gap-1 rounded-full bg-emerald-500/90 px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-sm"><TrendingUp className="h-2.5 w-2.5" />Rising</span>}
            {p.trend === "new" && <span className="flex items-center gap-1 rounded-full bg-blue-500/90 px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-sm"><Zap className="h-2.5 w-2.5" />New</span>}
            {p.badge === "bestseller" && <span className="rounded-full bg-amber-500/90 px-2.5 py-1 text-[10px] font-black text-black backdrop-blur-sm">Bestseller</span>}
            {/* Teal, not purple. Pi's trademark guidance asks third-party
                apps not to build their design on Pi's brand palette, and a
                saturated violet pill is the most Pi-looking thing a listing
                card can wear. Teal is the app's own secondary accent. */}
            {p.badge === "exclusive" && <span className="rounded-full bg-teal-500/90 px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-sm">Exclusive</span>}
            {p.badge === "premium"   && <span className="rounded-full bg-zinc-800/90 border border-amber-400/40 px-2.5 py-1 text-[10px] font-black text-amber-400 backdrop-blur-sm">Premium</span>}
          </div>
          {/* Official / high-value badges */}
          <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
            {isOfficial && <span className="flex items-center gap-1.5 rounded-full bg-blue-600/90 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm"><Building className="h-2.5 w-2.5" />Official</span>}
            {isHighValue && <span className="flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-amber-400 backdrop-blur-sm"><Lock className="h-2.5 w-2.5" />Escrow</span>}
          </div>
          {/* Bottom: price overlay */}
          <div className="absolute bottom-0 inset-x-0 px-4 pb-3 pt-6">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[22px] font-black text-amber-400 drop-shadow-lg leading-none">{fmtPi(activeOffer.price)}</p>
                {p.originalPrice && (
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[12px] text-white/60 line-through">{fmtPi(p.originalPrice)}</span>
                    <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-white">
                      -{Math.round((1 - p.price / p.originalPrice) * 100)}%
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-col items-end gap-1">
                {/* منتج بلا تقييمات كان يعرض 4.6 نجمة: قيمة افتراضية في القاعدة لا رأي أحد. */}
                {p.reviewCount > 0 ? <>
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => <Star key={i} className={`h-3.5 w-3.5 ${i <= Math.floor(p.rating) ? "fill-amber-400 text-amber-400" : "fill-white/20 text-white/20"}`} />)}
                  <span className="text-[12px] font-black text-white ml-1">{p.rating}</span>
                </div>
                <span className="text-[10px] text-white/60">{`${p.reviewCount} review${p.reviewCount === 1 ? "" : "s"}`}</span>
                </> : <span className="text-[10px] text-white/70">No reviews yet</span>}
              </div>
            </div>
          </div>
        </ProductGallery>

        {/* Product name + stats */}
        <div className="border-b border-border px-4 pt-3 pb-3 space-y-2.5">
          <h1 className="text-[17px] font-black leading-snug">{p.name}</h1>
          {/* Seller row with country */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">by</span>
            <span className="text-[11px] font-semibold text-foreground">{activeOffer.merchantName}</span>
            {p.sellerAccountType && p.sellerAccountType !== "standard" && (
              <AccountBadge type={p.sellerAccountType} size="sm" />
            )}
            {p.sellerCountry && (
              <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
                <span className="text-sm">{getCountryFlag(p.sellerCountry)}</span>
                {p.sellerCountry}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {p.viewCount > 0 && (
              <span className="flex items-center gap-1 rounded-full border border-border bg-secondary/50 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
                <Eye className="h-3 w-3" />{fmtNum(p.viewCount)} views
              </span>
            )}
            <span className="flex items-center gap-1 rounded-full border border-border bg-secondary/50 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
              <ShoppingCart className="h-3 w-3" />{fmtNum(p.sold)} sold
            </span>
            <span className="flex items-center gap-1 rounded-full border border-border bg-secondary/50 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground capitalize">
              <Tag className="h-3 w-3" />{p.category}
            </span>
            {p.dealEndsAt && (
              <span className="flex items-center gap-1 rounded-full border border-red-400/30 bg-red-400/10 px-2.5 py-1 text-[10px] font-bold text-red-400">
                <Clock className="h-3 w-3" />{p.dealLabel || "Deal ends"} · <DealCountdown endsAt={p.dealEndsAt} />
              </span>
            )}
          </div>
        </div>

        {/* Tabs — Compare first */}
        <div className="flex border-b border-border shrink-0">
          {(["compare", "overview", "reviews"] as const).map(t => (
            <button key={t} onClick={() => setDetailTab(t)}
              className={`flex-1 py-2.5 text-[12px] font-bold capitalize transition-colors ${detailTab === t ? "border-b-2 border-teal-500 text-teal-700 dark:text-teal-400" : "text-muted-foreground hover:text-foreground"}`}>
              {t === "compare" ? "Prices" : t === "overview" ? "Info" : "Reviews"}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4">
          {/* PRICES TAB — shown first */}
          {detailTab === "compare" && (
            <PriceGateway product={p} selectedOffer={selectedOffer} onSelect={setSelectedOffer} />
          )}

          {/* INFO TAB */}
          {detailTab === "overview" && (
            <div className="space-y-3">
              {/* Seller card with trust stats */}
              <div className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${isOfficial ? "bg-blue-500/15" : "bg-secondary"}`}>
                    {isOfficial ? <Building className="h-6 w-6 text-blue-400" /> : <Store className="h-6 w-6 text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-black truncate">{p.seller}</p>
                      {p.sellerCountry && (
                        <span className="text-base shrink-0" title={p.sellerCountry}>{getCountryFlag(p.sellerCountry)}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <AccountBadge type={p.sellerAccountType} size="sm" />
                      {p.sellerCountry && (
                        <span className="text-[9px] text-muted-foreground">{p.sellerCountry}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {trustTotal !== null ? (
                      <>
                        <p className={`text-xl font-black ${trustTotal >= 90 ? "text-emerald-400" : trustTotal >= 75 ? "text-amber-400" : "text-red-400"}`}>{trustTotal}</p>
                        <p className="text-[9px] text-muted-foreground leading-none">/ 100 Trust</p>
                      </>
                    ) : (
                      <span className="rounded-full border border-border px-2 py-1 text-[9px] font-bold text-muted-foreground">
                        New seller
                      </span>
                    )}
                  </div>
                </div>
                {trustTotal !== null ? (
                  <Progress value={trustTotal} className="h-1.5" />
                ) : (
                  // No completed sales and no reviews. There is nothing to
                  // score, so the buyer is told that instead of being shown
                  // a bar filled to a number that came from the tier they
                  // signed up on. Escrow is the protection here, not a rating.
                  <p className="rounded-xl border border-dashed border-border p-2.5 text-[10px] leading-relaxed text-muted-foreground">
                    This seller has no completed sales or reviews yet, so there is no record to
                    judge them on. Your payment stays held until you confirm the item arrived.
                  </p>
                )}
                {sellerTrust && (sellerTrust.reviews_count > 0 || sellerTrust.completed_orders > 0) ? (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-secondary/50 p-2 text-center">
                      <p className="text-[14px] font-black text-amber-400">{sellerTrust.avg_rating}★</p>
                      <p className="text-[9px] text-muted-foreground">Avg Rating</p>
                    </div>
                    <div className="rounded-xl bg-secondary/50 p-2 text-center">
                      <p className="text-[14px] font-black text-emerald-400">{sellerTrust.completed_orders}</p>
                      <p className="text-[9px] text-muted-foreground">Orders Done</p>
                    </div>
                    <div className="rounded-xl bg-secondary/50 p-2 text-center">
                      <p className="text-[14px] font-black">{sellerTrust.reviews_count}</p>
                      <p className="text-[9px] text-muted-foreground">Reviews</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[10px] text-muted-foreground">New seller — trust score grows with each completed order and review.</p>
                )}
              </div>

              {/* Product details table */}
              <div className="rounded-2xl border border-border bg-card overflow-hidden">
                <p className="px-4 pt-3 pb-1.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground">Product Details</p>
                {([
                  { label: "Category",       value: categoryLabel(p.category) },
                  { label: "Trend",          value: p.trend === "hot" ? "🔥 Hot right now" : p.trend === "up" ? "📈 Rising" : p.trend === "new" ? "🆕 New arrival" : "Stable" },
                  { label: "Rating",         value: p.reviewCount > 0 ? `${p.rating} / 5 (${p.reviewCount})` : "No reviews yet" },
                  { label: "Units Sold",     value: fmtNum(p.sold) },
                  p.viewCount > 0 ? { label: "Total Views", value: fmtNum(p.viewCount) } : null,
                  p.sellerCountry ? { label: "Seller Country", value: `${getCountryFlag(p.sellerCountry)} ${p.sellerCountry}` } : null,
                  p.location?.city ? { label: "Origin",    value: p.location.city } : null,
                  p.originalPrice ? { label: "Was",        value: fmtPi(p.originalPrice) } : null,
                  { label: "Verified",       value: p.verified ? "✓ Yes" : "Pending" },
                  { label: "Blockchain ID",  value: p.blockchainId ? p.blockchainId.slice(0, 14) + "…" : "—" },
                ] as ({ label: string; value: string } | null)[]).filter(Boolean).map((row, i, arr) => row && (
                  <div key={row.label} className={`flex items-center justify-between px-4 py-2.5 ${i < arr.length - 1 ? "border-b border-border" : ""}`}>
                    <span className="text-[12px] text-muted-foreground">{row.label}</span>
                    <span className="text-[12px] font-semibold text-right max-w-[58%] truncate capitalize">{row.value}</span>
                  </div>
                ))}
              </div>

              {/* Escrow protection */}
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-3.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                <div>
                  <p className="text-[11px] font-bold text-emerald-400">Escrow Protection</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-relaxed">
                    Your Pi is held securely in escrow and only released to the seller after you confirm receipt. Dispute? Get a full refund.
                  </p>
                </div>
              </div>

              {/* Verification guarantee */}
              <div className="flex items-start gap-3 rounded-2xl border border-blue-400/20 bg-blue-400/5 p-3.5">
                <BadgeCheck className="h-4 w-4 shrink-0 text-blue-400 mt-0.5" />
                <div>
                  {/* "Counterfeits are structurally blocked" described a
                      structure that does not exist: a product row has no
                      verification field, so nothing is checked and nothing
                      is blocked. What is real is the escrow, which is why
                      the panel now promises that instead. */}
                  <p className="text-[11px] font-bold text-blue-400">Your payment is protected</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-relaxed">
                    Pi confirms the payment before the order exists, and the money stays held
                    until you confirm the item arrived. Open a dispute and it stays held.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* REVIEWS TAB — تقييمات حقيقية من القاعدة */}
          {detailTab === "reviews" && (
            <div className="space-y-3">
              <div className="flex items-center gap-4 rounded-2xl border border-border bg-secondary/30 p-3">
                <p className="text-4xl font-black text-amber-400">{avgRating || "—"}</p>
                <div>
                  <div className="flex gap-0.5">
                    {[1,2,3,4,5].map(i => (
                      <Star key={i} className={`h-4 w-4 ${i <= Math.floor(avgRating) ? "fill-amber-400 text-amber-400" : "text-border"}`} />
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {`${reviews.length} review${reviews.length === 1 ? "" : "s"}`}
                    {reviews.some(r => r.verified) && ` · ${reviews.filter(r => r.verified).length} purchase-verified`}
                  </p>
                </div>
              </div>

              {/* أضف/عدّل تقييمك — نجوم حقيقية تُحفظ في القاعدة */}
              {buyerUser ? (
                <div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-3 space-y-2">
                  <p className="text-[11px] font-bold">Your rating</p>
                  <div className="flex gap-1">
                    {[1,2,3,4,5].map(i => (
                      <button key={i} onClick={() => setMyRating(i)} aria-label={`Rate ${i} star${i>1?"s":""}`} className="active:scale-90 transition-transform">
                        <Star className={`h-7 w-7 ${i <= myRating ? "fill-amber-400 text-amber-400" : "text-border"}`} />
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={myReviewText}
                    onChange={e => setMyReviewText(e.target.value)}
                    maxLength={300}
                    rows={2}
                    placeholder="Share your experience (optional)…"
                    className="w-full rounded-xl input-field px-3 py-2 text-[12px] resize-none"
                  />
                  <button onClick={submitReview} disabled={savingReview || myRating < 1}
                    className={`w-full rounded-xl py-2.5 text-[12px] font-bold transition-all active:scale-[0.99] disabled:opacity-50 ${reviewSaved ? "bg-emerald-400 text-black" : "bg-amber-400 text-black"}`}>
                    {savingReview ? "Saving…" : reviewSaved ? "Saved ✓" : "Submit Rating"}
                  </button>
                </div>
              ) : (
                <p className="rounded-xl border border-border bg-secondary/30 px-3 py-3 text-[11px] text-muted-foreground text-center">
                  Sign in to rate this product
                </p>
              )}

              {!reviewsLoaded ? (
                <div className="h-16 rounded-xl bg-secondary/40 animate-pulse" />
              ) : reviews.length === 0 ? (
                <p className="rounded-xl border border-border bg-secondary/30 px-3 py-5 text-[11px] text-muted-foreground text-center">
                  No reviews yet — be the first to rate this product.
                </p>
              ) : (
                reviews.map(r => (
                  <div key={r.id} className="rounded-xl border border-border bg-secondary/30 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold">{r.username}</span>
                        {r.verified && <span className="rounded-full bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">Verified purchase</span>}
                      </div>
                      <div className="flex gap-0.5">
                        {[1,2,3,4,5].map(i => (
                          <Star key={i} className={`h-2.5 w-2.5 ${i <= r.rating ? "fill-amber-400 text-amber-400" : "text-border"}`} />
                        ))}
                      </div>
                    </div>
                    {r.body && <p className="text-[11px] leading-relaxed text-muted-foreground">{r.body}</p>}
                  </div>
                ))
              )}
            </div>
          )}

          <RelatedProducts product={p} onOpen={setSimilarSelected} />
        </div>
      </div>

      {similarSelected && <ProductDetail product={similarSelected} onClose={() => setSimilarSelected(null)} />}

      {/* CTA */}
      <div className="border-t border-border bg-background/95 backdrop-blur-sm px-4 pt-3 pb-safe shrink-0 space-y-2">
        {paymentError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-[11px] text-red-400">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" /><span>{paymentError}</span>
          </div>
        )}
        {done ? (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 py-3.5 flex items-center justify-center gap-2">
            <CheckCheck className="h-5 w-5 text-emerald-400" />
            <p className="text-sm font-bold text-emerald-400">Order Confirmed!</p>
          </div>
        ) : isDemoListing(p.sellerUserId, p.seller) ? (
          // الخادم يرفض الموافقة على دفع هذه المنتجات أيضاً (api/dabia/payments).
          <div role="note" className="flex items-center gap-3 rounded-2xl border border-border bg-secondary/40 px-4 py-3">
            <Info className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Demo product</p>
              <p className="text-[11px] text-muted-foreground">Shown as an example. It is not for sale.</p>
            </div>
            <span className="shrink-0 text-[14px] font-black text-amber-400">{fmtPi(activeOffer.price)}</span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-[11px] px-0.5">
              <span className="text-muted-foreground flex items-center gap-1"><ShieldCheck className="h-3 w-3 text-emerald-400" />Protected by escrow</span>
              <span className="font-black text-amber-400 text-[14px]">{fmtPi(activeOffer.price)}</span>
            </div>
            {buyerUser && p.sellerUserId && String(p.sellerUserId) !== String(buyerUser.id) ? (
              <div className="flex gap-2">
                <button onClick={async () => {
                  const tid = await openDMThread(buyerUser.id!, p.sellerUserId!)
                  if (tid) window.location.href = `/messages/${tid}`
                }} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-border active:scale-95 transition-transform">
                  <MessageCircle className="h-5 w-5 text-muted-foreground" />
                </button>
                {/* The checkout panel renders only when buyerUser exists, so
                    for a signed-out visitor this button set a state nothing
                    read and absolutely nothing happened — the most prominent
                    control on the page, silently inert. It sends them to
                    sign in instead, which is the step they are missing. */}
                {buyerUser ? (
                  <button disabled={paying} onClick={() => { setPaymentError(""); setShowCheckout(true) }}
                    className="btn-primary flex-1 rounded-2xl py-3 text-sm font-bold text-black flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.98] transition-transform">
                    {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
                    Buy Now with Pi
                  </button>
                ) : (
                  <Link href="/login"
                    className="btn-primary flex-1 rounded-2xl py-3 text-sm font-bold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
                    <ShoppingCart className="h-4 w-4" />
                    Sign in to buy
                  </Link>
                )}
              </div>
            ) : (
              buyerUser ? (
                <button disabled={paying} onClick={() => { setPaymentError(""); setShowCheckout(true) }}
                  className="btn-primary w-full rounded-2xl py-3.5 text-sm font-bold text-black flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.98] transition-transform">
                  {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
                  Buy Now with Pi
                </button>
              ) : (
                <Link href="/login"
                  className="btn-primary w-full rounded-2xl py-3.5 text-sm font-bold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
                  <ShoppingCart className="h-4 w-4" />
                  Sign in to buy
                </Link>
              )
            )}
          </>
        )}
      </div>

      {/* نافذة إتمام الطلب — كمية + بيانات شحن + ملخص + دفع */}
      {showCheckout && buyerUser && (
        <CheckoutSheet
          product={p} unitPrice={activeOffer.price} user={buyerUser} paying={paying} error={paymentError}
          onClose={() => setShowCheckout(false)}
          onPayPi={handleBuyWithPi}
        />
      )}

      {/* تأكيد الطلب مع رقم التتبّع */}
      {done && placedOrder && (
        <OrderPlacedSheet order={placedOrder} onClose={() => { setDone(false); setPlacedOrder(null); onClose() }} />
      )}
    </div>
  )
})

// ── نافذة إتمام الطلب الاحترافية ─────────────────────────────────────────────
function CheckoutSheet({ product, unitPrice, user, paying, error, onClose, onPayPi }: {
  product: Product; unitPrice: number; user: DBUser; paying: boolean; error: string
  onClose: () => void; onPayPi: (co: CheckoutData) => void
}) {
  useCloseOnBack(onClose)
  const maxStock = (product as any).stock ?? 99
  const [qty, setQty] = useState(1)
  const [co, setCo] = useState<CheckoutData>({
    quantity: 1,
    recipient_name: user.username || "",
    recipient_phone: (user as any).phone || "",
    ship_country: user.country || "",
    ship_city: "", ship_address: "", ship_postal: "",
  })
  const [touched, setTouched] = useState(false)
  const set = (k: keyof CheckoutData) => (e: React.ChangeEvent<HTMLInputElement>) => setCo(c => ({ ...c, [k]: e.target.value }))
  const total = +(unitPrice * qty).toFixed(4)
  const valid = co.recipient_name.trim() && co.recipient_phone.trim() && co.ship_country.trim() && co.ship_city.trim() && co.ship_address.trim()

  const submit = () => {
    setTouched(true)
    if (!valid) return
    onPayPi({ ...co, quantity: qty })
  }

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8 max-h-[92vh] overflow-y-auto space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-black">Checkout</p>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>

        {/* ملخص المنتج + الكمية */}
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-secondary/30 p-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-secondary flex items-center justify-center text-2xl">
            {product.image.startsWith("http") ? <img src={product.image} alt="" className="h-full w-full object-cover" /> : product.image}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold">{product.name}</p>
            <p className="text-[12px] font-black text-amber-400">{fmtPi(unitPrice)}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setQty(q => Math.max(1, q - 1))} className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-lg font-bold active:scale-90">−</button>
            <span className="w-6 text-center text-sm font-black">{qty}</span>
            <button onClick={() => setQty(q => Math.min(maxStock, q + 1))} className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-lg font-bold active:scale-90">+</button>
          </div>
        </div>

        {/* بيانات الشحن */}
        <div className="space-y-2">
          <p className="text-[12px] font-bold flex items-center gap-1.5"><Truck className="h-3.5 w-3.5 text-amber-400" />Shipping details</p>
          <div className="grid grid-cols-2 gap-2">
            <input value={co.recipient_name} onChange={set("recipient_name")} placeholder="Full name *" className="col-span-2 rounded-xl input-field px-3 py-2.5 text-sm" />
            <input value={co.recipient_phone} onChange={set("recipient_phone")} placeholder="Phone *" inputMode="tel" className="col-span-2 rounded-xl input-field px-3 py-2.5 text-sm" />
            <input value={co.ship_country} onChange={set("ship_country")} placeholder="Country *" className="rounded-xl input-field px-3 py-2.5 text-sm" />
            <input value={co.ship_city} onChange={set("ship_city")} placeholder="City *" className="rounded-xl input-field px-3 py-2.5 text-sm" />
            <input value={co.ship_address} onChange={set("ship_address")} placeholder="Street address *" className="col-span-2 rounded-xl input-field px-3 py-2.5 text-sm" />
            <input value={co.ship_postal} onChange={set("ship_postal")} placeholder="Postal code (optional)" className="col-span-2 rounded-xl input-field px-3 py-2.5 text-sm" />
          </div>
          {touched && !valid && <p className="text-[11px] text-red-400">Please fill all required (*) fields</p>}
        </div>

        {/* ملخص السعر */}
        <div className="rounded-2xl border border-border bg-secondary/20 p-3 space-y-1 text-[12px]">
          <div className="flex justify-between text-muted-foreground"><span>{fmtPi(unitPrice)} × {qty}</span><span>{fmtPi(total)}</span></div>
          <div className="flex justify-between text-muted-foreground"><span>Shipping</span><span>Arranged with seller</span></div>
          <div className="flex justify-between pt-1 border-t border-border text-sm font-black"><span>Total</span><span className="text-amber-400">{fmtPi(total)}</span></div>
        </div>

        {/* حماية المشتري — ضمان (Escrow) */}
        <div className="flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[10px] leading-relaxed text-muted-foreground"><span className="font-bold text-emerald-400">Buyer protection:</span> your payment is held securely and only released to the seller after you confirm you received the order. Track it end-to-end with your order number.</p>
        </div>

        {error && <p className="rounded-lg bg-red-400/10 px-3 py-2 text-[11px] text-red-400">{error}</p>}

        <button onClick={submit} disabled={paying}
          className="btn-primary w-full rounded-2xl py-3 text-sm font-bold text-black flex items-center justify-center gap-2 disabled:opacity-50">
          {paying ? <><Loader2 className="h-4 w-4 animate-spin" />Processing…</> : <><ShoppingCart className="h-4 w-4" />Place Order · Pay {fmtPi(total)}</>}
        </button>
      </div>
    </div>
  )
}

// ── تأكيد الطلب مع رقم التتبّع ───────────────────────────────────────────────
function OrderPlacedSheet({ order, onClose }: { order: DBOrder; onClose: () => void }) {
  useCloseOnBack(onClose)
  const [copied, setCopied] = useState(false)
  return (
    <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/70 backdrop-blur-sm p-6" onClick={onClose}>
      <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 text-center space-y-4" onClick={e => e.stopPropagation()}>
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500"><CheckCheck className="h-8 w-8 text-white" /></div>
        <div>
          <p className="text-lg font-black">Order placed!</p>
          <p className="text-[12px] text-muted-foreground mt-1">Your payment is confirmed and the seller has been notified.</p>
        </div>
        <div className="rounded-2xl border border-border bg-secondary/30 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Order number</p>
          <p className="text-lg font-black tracking-wide text-amber-400">{order.order_number}</p>
          <button onClick={() => { navigator.clipboard?.writeText(order.order_number || ""); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
            className="mt-1 text-[11px] font-semibold text-muted-foreground">{copied ? "Copied ✓" : "Tap to copy"}</button>
        </div>
        <p className="text-[11px] text-muted-foreground">Track it anytime from <span className="font-bold text-foreground">Profile → My Orders</span>.</p>
        <button onClick={onClose} className="w-full rounded-2xl bg-amber-400 py-3 text-sm font-bold text-black">Done</button>
      </div>
    </div>
  )
}

// ─── Notification panel ───────────────────────────────────────────────────────
const NotifPanel = memo(function NotifPanel({ notifs, onClose }: { notifs: RealNotif[]; onClose: () => void }) {
  const iconMap: Record<string, React.ReactNode> = {
    account: <ShieldCheck className="h-4 w-4 text-amber-400" />,
    order:   <Truck className="h-4 w-4 text-emerald-400" />,
    deal: <Tag className="h-4 w-4 text-emerald-400" />, follow: <UserPlus className="h-4 w-4 text-amber-400" />,
    message: <MessageCircle className="h-4 w-4 text-blue-400" />, dispute: <AlertCircle className="h-4 w-4 text-red-400" />,
    post: <Sparkles className="h-4 w-4 text-blue-400" />,
    price_drop: <Tag className="h-4 w-4 text-emerald-400" />, new_arrival: <Sparkles className="h-4 w-4 text-blue-400" />,
    trending: <TrendingUp className="h-4 w-4 text-amber-400" />,
    group_invite: <Users className="h-4 w-4 text-teal-400" />, auction: <Radio className="h-4 w-4 text-amber-400" />,
  }
  const Row = ({ n }: { n: RealNotif }) => (
    <div className={`flex items-start gap-3 border-b border-border px-4 py-3.5 ${!n.read ? "bg-secondary/30" : ""}`}>
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
        {iconMap[n.type] ?? <Bell className="h-4 w-4 text-muted-foreground" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${!n.read ? "font-bold" : "font-medium"}`}>{n.title}</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground mt-0.5">{n.body}</p>
        <p className="mt-1 text-[10px] text-muted-foreground">{new Date(n.time).toLocaleDateString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
      </div>
      {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden />}
    </div>
  )
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-slide-up">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3 pt-safe shrink-0">
        <button onClick={onClose} className="rounded-xl border border-border p-2 hover:bg-secondary" aria-label="Close"><X className="h-4 w-4" /></button>
        <p className="text-sm font-bold">Notifications</p>
        <span className="ml-auto text-[11px] text-muted-foreground">{notifs.filter(n => !n.read).length} unread</span>
      </header>
      <div className="flex-1 overflow-y-auto">
        {notifs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground py-16">
            <Bell className="h-10 w-10 opacity-30" /><p className="text-sm">All caught up</p>
          </div>
        ) : notifs.map(n => (
          n.link
            ? <Link key={n.id} href={n.link} onClick={onClose} className="block"><Row n={n} /></Link>
            : <div key={n.id}><Row n={n} /></div>
        ))}
      </div>
    </div>
  )
})

// ─── Search overlay ───────────────────────────────────────────────────────────
const SearchOverlay = memo(function SearchOverlay({ onClose }: { onClose: () => void }) {
  useCloseOnBack(onClose)
  const [query, setQuery] = useState("")
  const { data } = useTrends("All", "smart")
  const { user: searchUser } = useUserAuth()
  const [selected, setSelected] = useState<Product | null>(null)

  // ── بحث بالصوت — Web Speech API، يظهر الزر فقط إن كان المتصفح يدعمه فعلياً ──
  const [listening, setListening] = useState(false)
  const speechSupported = typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  const recognitionRef = useRef<any>(null)
  const startVoiceSearch = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return
    try {
      const rec = new SR()
      recognitionRef.current = rec
      rec.lang = document.documentElement.lang && document.documentElement.lang !== "en" ? document.documentElement.lang : "en-US"
      rec.interimResults = true
      rec.onresult = (e: any) => {
        const transcript = Array.from(e.results).map((r: any) => r[0].transcript).join("")
        setQuery(transcript)
      }
      rec.onend = () => setListening(false)
      rec.onerror = () => setListening(false)
      setListening(true)
      rec.start()
    } catch { setListening(false) }
  }, [])
  const stopVoiceSearch = useCallback(() => { try { recognitionRef.current?.stop() } catch {}; setListening(false) }, [])

  // ── بحث بالصور — بصمة إدراكية محلية تقارن صورتك بصور المنتجات ────────────
  const imageInputRef = useRef<HTMLInputElement>(null)
  const [imageResults, setImageResults] = useState<Product[] | null>(null)
  const [imageSearching, setImageSearching] = useState(false)
  const handleImageSearch = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = "" // يسمح بإعادة اختيار نفس الملف
    if (!file || !data?.ranked) return
    setImageSearching(true); setQuery(""); setImageResults(null)
    try {
      const ranked = await rankByImageSimilarity(file, data.ranked)
      setImageResults(ranked)
    } finally { setImageSearching(false) }
  }, [data])

  const results = useMemo(() => {
    if (!query.trim() || !data?.ranked) return []
    const q = query.toLowerCase()
    return data.ranked.filter(p => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.seller.toLowerCase().includes(q))
  }, [query, data])

  // بحث موحّد: أشخاص + مجتمعات (إلى جانب المنتجات) — مثل البحث الشامل عالمياً
  const [people, setPeople] = useState<Awaited<ReturnType<typeof searchAccounts>>>([])
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof getGroups>>>([])
  useEffect(() => {
    const q = query.trim()
    if (q.length < 1) { setPeople([]); setGroups([]); return }
    let active = true
    const t = setTimeout(() => {
      searchAccounts(q).then(r => { if (active) setPeople(r.slice(0, 6)) })
      getGroups({ search: q, limit: 6 }).then(r => { if (active) setGroups(r) })
    }, 250)
    return () => { active = false; clearTimeout(t) }
  }, [query])

  // أعلى المنتجات رواجاً فعلياً (المعروضة أصلاً بترتيب محرّك التراند الحقيقي)
  const trendingTerms = useMemo(() => (data?.ranked ?? []).slice(0, 4).map(p => p.name), [data])
  const categories = useMemo(() => Array.from(new Set((data?.ranked ?? []).map(p => p.category).filter(Boolean))).slice(0, 8), [data])

  if (selected) return <ProductDetail product={selected} onClose={() => setSelected(null)} />

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3 pt-safe">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 focus-within:border-amber-400/50 transition-colors">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input autoFocus value={query} onChange={e => { setQuery(e.target.value); setImageResults(null) }} placeholder="Search products, people & communities…" className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          {query && <button onClick={() => setQuery("")} aria-label="Clear"><X className="h-4 w-4 text-muted-foreground" /></button>}
          {speechSupported && (
            <button onClick={listening ? stopVoiceSearch : startVoiceSearch} aria-label="Voice search"
              className={`shrink-0 ${listening ? "text-red-400 animate-pulse" : "text-muted-foreground"}`}>
              <Mic className="h-4 w-4" />
            </button>
          )}
          <button onClick={() => imageInputRef.current?.click()} aria-label="Search by image" className="shrink-0 text-muted-foreground">
            <ImageIcon className="h-4 w-4" />
          </button>
          <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageSearch} />
        </div>
        <button onClick={onClose} className="shrink-0 text-sm font-semibold text-muted-foreground hover:text-foreground">Cancel</button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {listening && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-red-400/20 bg-red-400/5 px-3 py-2.5 text-[12px] text-red-400">
            <Mic className="h-4 w-4 animate-pulse" />Listening… speak now
          </div>
        )}
        {imageSearching && (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
            <p className="text-sm">Matching your image against listings…</p>
          </div>
        )}
        {imageResults !== null && !imageSearching && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[11px] text-muted-foreground">{imageResults.length} visually similar result{imageResults.length === 1 ? "" : "s"}</p>
              <button onClick={() => setImageResults(null)} className="text-[11px] font-semibold text-amber-400">Clear image search</button>
            </div>
            {imageResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
                <ImageIcon className="h-10 w-10 opacity-30" />
                <p className="text-sm">No visually similar products found</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {imageResults.map(p => <ProductCard key={p.id} product={p} onOpen={setSelected} currentUser={searchUser} />)}
              </div>
            )}
          </div>
        )}
        {!query && imageResults === null && !imageSearching && (
          <div className="space-y-4">
            {trendingTerms.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold text-muted-foreground">Trending now</p>
                <div className="space-y-1.5">
                  {trendingTerms.map(term => (
                    <button key={term} onClick={() => setQuery(term)} className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left hover:bg-secondary/40 transition-colors">
                      <TrendingUp className="h-4 w-4 shrink-0 text-amber-400" />
                      <span className="flex-1 text-sm truncate">{term}</span>
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {categories.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold text-muted-foreground">Categories</p>
                <div className="flex flex-wrap gap-2">
                  {categories.map(cat => (
                    <button key={cat} onClick={() => setQuery(cat)} className="rounded-xl border border-border bg-secondary/40 px-3 py-1.5 text-xs font-medium hover:border-amber-400/30 transition-colors">{categoryLabel(cat)}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {query && results.length === 0 && people.length === 0 && groups.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
            <Search className="h-10 w-10 opacity-30" />
            <p className="text-sm">No results for "{query}"</p>
          </div>
        )}
        {query && imageResults === null && (people.length > 0 || groups.length > 0 || results.length > 0) && (
          <div className="space-y-5">
            {/* أشخاص */}
            {people.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">People</p>
                {people.map(acc => (
                  <Link key={acc.id} href={`/u/${acc.id}`} onClick={onClose} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-[12px] font-bold overflow-hidden">
                      {acc.avatar_url ? <img src={acc.avatar_url} alt="" className="h-full w-full object-cover" /> : (acc.username || "U")[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold truncate">{acc.store_name || acc.username}</p>
                      <p className="text-[11px] text-muted-foreground truncate">@{acc.username}{acc.role && acc.role !== "buyer" ? ` · ${acc.role}` : ""}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </Link>
                ))}
              </div>
            )}
            {/* مجتمعات */}
            {groups.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Communities</p>
                {groups.map(g => (
                  <Link key={g.id} href={`/groups/${g.id}`} onClick={onClose} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${g.is_official ? "bg-blue-500/15" : "bg-secondary"}`}>
                      {g.avatar_url ? <img src={g.avatar_url} alt="" className="h-full w-full object-cover rounded-xl" /> : <Users className="h-4 w-4 text-muted-foreground" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold truncate flex items-center gap-1">{g.name}{g.is_official && <BadgeCheck className="h-3.5 w-3.5 text-blue-400" />}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{g.member_count ?? 0} members{g.category ? ` · ${g.category}` : ""}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </Link>
                ))}
              </div>
            )}
            {/* منتجات */}
            {results.length > 0 && (
              <div>
                <p className="mb-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Products ({results.length})</p>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {results.map(p => <ProductCard key={p.id} product={p} onOpen={setSelected} currentUser={searchUser} />)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
})

// ─── ملاحظة: AuctionCard القديمة (وهمية، تتصل بـ /api/dabia/auctions الوهمي
// وتعرض "Blockchain-verified" كاذباً) حُذفت بالكامل — استُبدلت بـ RealAuctionCard
// الحقيقية أدناه التي تتصل بـ Supabase Realtime فعلياً

// ─── Group shop card ──────────────────────────────────────────────────────────
// ─── ملاحظة: GroupShopCard القديمة (تتصل بـ /api/dabia/group-shop الوهمي)
// حُذفت — استُبدلت بـ RealGroupDealCard التي تتصل بجدول group_deals الحقيقي

// ─── AI assistant ──────────────────────────────────────────────────────────────
const AIAssistant = memo(function AIAssistant() {
  const [open, setOpen] = useState(false)
  const [tips, setTips] = useState<string[]>([])
  const [loadingTips, setLoadingTips] = useState(false)

  const loadTips = useCallback(async () => {
    setLoadingTips(true)
    try {
      const products = await getProducts({ limit: 20 })
      const newTips: string[] = []
      if (products.length > 0) {
        const cheapest = [...products].sort((a, b) => a.price - b.price)[0]
        const topRated  = products.filter(p => (p.review_count ?? 0) > 0).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0]
        if (cheapest) newTips.push(`Best price right now: "${cheapest.name}" at ${cheapest.price}π`)
        if (topRated && (topRated.rating ?? 0) > 0) newTips.push(`Top rated: "${topRated.name}" — ${topRated.rating}★ (${topRated.review_count ?? 0} reviews)`)
        newTips.push(`${products.length} real product${products.length === 1 ? "" : "s"} currently listed on Dabia`)
      } else {
        newTips.push("No products listed yet — be the first merchant to add one!")
      }
      setTips(newTips)
    } catch {
      setTips(["Could not load live data right now."])
    } finally {
      setLoadingTips(false)
    }
  }, [])

  return (
    <>
      {/* Floating button — only visible outside home to avoid obscuring feed */}
      <button onClick={() => { setOpen(true); loadTips() }}
        className="fixed bottom-24 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-600 shadow-lg shadow-amber-500/30 transition-transform hover:scale-110 active:scale-95"
        aria-label="Open market tips">
        <Sparkles className="h-5 w-5 text-black" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="animate-slide-up w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                </div>
                <div>
                  <p className="text-sm font-bold">Market Tips</p>
                  <p className="text-[10px] text-muted-foreground">Based on real Dabia listings — not AI-generated</p>
                </div>
              </div>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-secondary" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>

            <div className="space-y-2">
              {loadingTips ? (
                <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-amber-400" /></div>
              ) : tips.map((tip, i) => (
                <div key={i} className="rounded-xl bg-secondary px-3 py-2.5 text-[12px] leading-relaxed">{tip}</div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
})

// ═══════════════════════════════════════════════════════════════════════════════
// ─── HOME TAB ─────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════════════════
// SOCIAL TAB — فيد اجتماعي للتفاعل مع المنتجات: لايك حقيقي، تعليقات حقيقية، مشاركة حقيقية
// مستقل تماماً عن HomeTab/DiscoverTab — لا يغيّر تصميمهما إطلاقاً
// ═══════════════════════════════════════════════════════════════════════════════
// ─── Share Modal — مشاركة حقيقية كاملة لكل وسائل التواصل + نسخ رابط دقيق للمنتج ──
// رابط مشاركة المنتج: يستخدم معامل استعلام على الجذر (/?p=ID) بدل مسار ديناميكي
// (/p/ID). السبب: استضافة التطبيق قد تُرجع الصفحة الرئيسية لأي مسار غير معروف،
// فرابط المسار الديناميكي كان يفتح الرئيسية بدل المنتج. الجذر يُحمَّل دائماً
// ويقرأ المعامل، فيفتح المنتج المطلوب بدقّة في كل الحالات. نستخدم origin الفعلي
// حتى يعمل الرابط مهما كان النطاق (لا نطاق مكتوب بالكود).
function buildProductShareUrl(productId: string): string {
  const origin = typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : "https://dabia4490.pinet.com"
  return `${origin}/?p=${productId}`
}

function ShareModal({ url, title, onClose, onShared, shareToSocial }: {
  url: string; title: string; onClose: () => void; onShared?: () => void
  // إن مُرّرت بيانات منتج + مستخدم مسجّل، يظهر خيار "النشر في تبويب Dabia الاجتماعي"
  shareToSocial?: { product: { id: string; name: string; price: number; image?: string }; user: DBUser }
}) {
  useCloseOnBack(onClose)
  const [copied, setCopied] = useState(false)
  const [postedToSocial, setPostedToSocial] = useState(false)
  const [postingSocial, setPostingSocial]   = useState(false)
  const encodedUrl = encodeURIComponent(url)
  const encodedText = encodeURIComponent(title)

  const postToSocial = async () => {
    if (!shareToSocial || postingSocial || postedToSocial) return
    setPostingSocial(true)
    const post = await sharePostFromProduct(shareToSocial.user.id!, shareToSocial.user.username, shareToSocial.product)
    setPostingSocial(false)
    if (post) { setPostedToSocial(true); onShared?.() }
  }

  const channels = [
    { name: "WhatsApp", color: "bg-emerald-500", icon: "💬", href: `https://wa.me/?text=${encodedText}%20${encodedUrl}` },
    { name: "Telegram", color: "bg-sky-500",     icon: "✈️", href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}` },
    { name: "Facebook", color: "bg-blue-600",     icon: "f",  href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}` },
    { name: "Messenger",color: "bg-blue-500",     icon: "💌", href: `https://www.facebook.com/dialog/send?link=${encodedUrl}&app_id=0&redirect_uri=${encodedUrl}` },
    { name: "X",        color: "bg-black",        icon: "𝕏",  href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}` },
    { name: "Email",    color: "bg-gray-500",      icon: "✉️", href: `mailto:?subject=${encodedText}&body=${encodedUrl}` },
  ]

  const copyLink = async () => {
    try { await navigator.clipboard?.writeText(url); setCopied(true); onShared?.(); setTimeout(() => setCopied(false), 2000) } catch {}
  }
  const openChannel = (href: string) => { window.open(href, "_blank"); onShared?.() }
  const nativeShare = async () => {
    if (navigator.share) { try { await navigator.share({ title, url }); onShared?.() } catch {} }
  }

  // تُعرض عبر Portal في جسم الصفحة: عرضها داخل بطاقة عليها transform/overflow
  // كان يجعل fixed يتموضع داخل البطاقة ويُقص، فتفشل المشاركة من خارج صفحة المنتج
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={e => { e.stopPropagation(); onClose() }}>
      <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm font-bold">Share</p>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>

        {/* داخل Dabia — النشر في التبويب الاجتماعي */}
        {shareToSocial && (
          <div className="mb-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Inside Dabia</p>
            <button onClick={postToSocial} disabled={postingSocial || postedToSocial}
              className={`w-full flex items-center gap-3 rounded-2xl border p-3 transition-all active:scale-[0.99] ${postedToSocial ? "border-emerald-400/30 bg-emerald-400/10" : "border-amber-400/30 bg-amber-400/10"}`}>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${postedToSocial ? "bg-emerald-400" : "bg-amber-400"}`}>
                {postingSocial ? <Loader2 className="h-5 w-5 text-black animate-spin" /> : postedToSocial ? <CheckCheck className="h-5 w-5 text-black" /> : <Users2 className="h-5 w-5 text-black" />}
              </div>
              <div className="text-left flex-1">
                <p className="text-[12px] font-bold">{postedToSocial ? "Posted to Dabia Social ✓" : "Post to Dabia Social"}</p>
                <p className="text-[10px] text-muted-foreground">{postedToSocial ? "Your followers can now like, comment & order" : "Share this listing to the social feed"}</p>
              </div>
            </button>
          </div>
        )}

        {/* خارج Dabia — كل وسائل التواصل */}
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Share outside</p>
        <div className="grid grid-cols-4 gap-3 mb-4">
          {channels.map(ch => (
            <button key={ch.name} onClick={() => openChannel(ch.href)} className="flex flex-col items-center gap-1.5">
              <div className={`flex h-12 w-12 items-center justify-center rounded-2xl text-lg text-white ${ch.color}`}>{ch.icon}</div>
              <span className="text-[10px] text-muted-foreground">{ch.name}</span>
            </button>
          ))}
          {typeof navigator !== "undefined" && (navigator as any).share && (
            <button onClick={nativeShare} className="flex flex-col items-center gap-1.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary"><Share2 className="h-5 w-5" /></div>
              <span className="text-[10px] text-muted-foreground">More</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-xl input-field px-3 py-2.5">
          <p className="flex-1 truncate text-[12px] text-muted-foreground">{url}</p>
          <button onClick={copyLink} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${copied ? "bg-emerald-400 text-black" : "bg-amber-400 text-black"}`}>
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

function SocialPostCard({ product, user }: { product: Product; user: DBUser | null }) {
  const [liked, setLiked]       = useState(false)
  const [likeCount, setLikeCount] = useState(0)
  const [shareCount, setShareCount] = useState(0)
  const [showComments, setShowComments] = useState(false)
  const [comments, setComments] = useState<DBComment[]>([])
  const [commentText, setCommentText] = useState("")
  const [copied, setCopied] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const productId = String(product.id)

  useEffect(() => {
    getLikeCount(productId).then(setLikeCount)
    getShareCount(productId).then(setShareCount)
    if (user?.id) isLikedByUser(user.id, productId).then(setLiked)
  }, [productId, user?.id])

  const handleLike = async () => {
    if (!user?.id) return
    const { liked: nowLiked } = await toggleLike(user.id, productId)
    setLiked(nowLiked)
    setLikeCount(c => nowLiked ? c + 1 : Math.max(0, c - 1))
  }

  const shareUrl = buildProductShareUrl(productId)
  const onSharedTracked = () => { recordShare(productId, user?.id); setShareCount(c => c + 1) }

  const openComments = async () => {
    setShowComments(true)
    const list = await getComments(productId)
    setComments(list)
  }

  const [commentError, setCommentError] = useState("")
  const submitComment = async () => {
    if (!user || !commentText.trim()) return
    setCommentError("")
    const { comment, error } = await addComment({
      product_id: productId, user_id: user.id!, username: user.username,
      avatar_url: user.avatar_url, text: commentText.trim(),
    })
    if (comment) { setComments(c => [comment, ...c]); setCommentText("") }
    else setCommentError(error || "Failed to post comment")
  }

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      {/* Seller header */}
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-sm font-black text-black">
          {(product.seller || "D")[0].toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold truncate">{product.seller}</p>
          <p className="text-[10px] text-muted-foreground">{product.category}</p>
        </div>
        {product.verified && <BadgeCheck className="h-4 w-4 text-amber-400 shrink-0" />}
      </div>

      {/* Image */}
      <div className="flex aspect-square items-center justify-center bg-gradient-to-br from-amber-400/10 to-amber-600/5 text-6xl">
        {product.image}
      </div>

      {/* Action bar — like, comment, share, copy link */}
      <div className="flex items-center gap-1 px-2 py-2">
        <button onClick={handleLike} disabled={!user}
          className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-secondary disabled:opacity-50">
          <Heart className={`h-5 w-5 transition-colors ${liked ? "fill-red-500 text-red-500" : "text-muted-foreground"}`} />
          <span className="text-[12px] font-semibold">{likeCount}</span>
        </button>
        <button onClick={openComments} className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-secondary">
          <MessageCircle className="h-5 w-5 text-muted-foreground" />
          <span className="text-[12px] font-semibold">{comments.length || ""}</span>
        </button>
        <button onClick={() => setShowShare(true)} className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-secondary">
          <Share2 className="h-5 w-5 text-muted-foreground" />
          <span className="text-[12px] font-semibold">{shareCount}</span>
        </button>
      </div>

      {showShare && (
        <ShareModal url={shareUrl} title={`Check out "${product.name}" on Dabia — ${product.price}π`} onClose={() => setShowShare(false)} onShared={onSharedTracked}
          shareToSocial={user ? { product: { id: String(product.id), name: product.name, price: product.price, image: product.image }, user } : undefined} />
      )}
      {/* Caption */}
      <div className="px-3 pb-3 space-y-0.5">
        <p className="text-[13px]"><span className="font-bold">{product.seller}</span> <span className="text-muted-foreground">{product.name} — </span><span className="font-bold text-amber-400">{product.price}π</span></p>
      </div>

      {/* Comments drawer — نظام تعليقات كامل (ردود/تفاعل/ذكر/إشراف) */}
      {showComments && (
        <div className="border-t border-border p-3">
          <CommentsThread threadId={productId} currentUser={user} ownerId={(product as any).sellerUserId} />
        </div>
      )}
    </div>
  )
}

function PollCard({ post, currentUserId }: { post: DBPost; currentUserId?: string }) {
  const [poll, setPoll] = useState(post.poll!)
  const [voted, setVoted] = useState(false)
  const [voting, setVoting] = useState(false)
  const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0)

  const handleVote = async (i: number) => {
    if (voted || !currentUserId || voting) return
    setVoting(true)
    const ok = await votePoll(String(post.id), i)
    setVoting(false)
    if (ok) {
      setVoted(true)
      setPoll(p => { const n = { ...p, options: [...p.options] }; n.options[i] = { ...n.options[i], votes: n.options[i].votes + 1 }; return n })
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-[13px] font-bold">{poll.question}</p>
      {poll.options.map((o, i) => {
        const pct = totalVotes > 0 ? Math.round((o.votes / totalVotes) * 100) : 0
        return (
          <button key={i} onClick={() => handleVote(i)} disabled={voted || voting}
            className="relative w-full overflow-hidden rounded-xl border border-border bg-secondary px-3 py-2.5 text-left disabled:opacity-90">
            <div className="absolute inset-y-0 left-0 bg-amber-400/15 transition-all" style={{ width: voted ? `${pct}%` : "0%" }} />
            <div className="relative flex items-center justify-between text-[12px]">
              <span>{o.text}</span>
              {voted && <span className="font-bold text-amber-400">{pct}%</span>}
            </div>
          </button>
        )
      })}
      <p className="text-[10px] text-muted-foreground">{`${totalVotes} vote${totalVotes === 1 ? "" : "s"}`}</p>
    </div>
  )
}

function PostCard({ post, currentUser, onRefresh, isFollowed, onToggleFollow, isNotified, onToggleNotify }: {
  post: DBPost; currentUser: DBUser | null; onRefresh: () => void
  isFollowed?: boolean; onToggleFollow?: (authorId: string) => void
  isNotified?: boolean; onToggleNotify?: (authorId: string) => void
}) {
  const [saved, setSaved] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [reposting, setReposting] = useState(false)
  const [repostMsg, setRepostMsg] = useState("")
  const [showComments, setShowComments] = useState(false)
  const [comments, setComments] = useState<DBComment[]>([])
  const [commentText, setCommentText] = useState("")
  const [commentError, setCommentError] = useState("")
  const postId = String(post.id)

  // تحكّم المالك: تعديل نص المنشور/الإعلان + حذفه + تثبيته
  const isOwner = !!currentUser?.id && String(post.user_id) === String(currentUser.id)
  const [showMenu, setShowMenu] = useState(false)
  const [editingPost, setEditingPost] = useState(false)
  const [editText, setEditText] = useState(post.text || "")
  const [savingEdit, setSavingEdit] = useState(false)
  const canEditText = post.type === "text" || post.type === "announcement"
  // بلاغ عن منشور مسيء (لغير المالك)
  const [showReport, setShowReport] = useState(false)
  const [reportReason, setReportReason] = useState("Spam or scam")
  const [reported, setReported] = useState(false)
  const submitReport = async () => {
    if (!currentUser?.id) return
    await reportContent(currentUser.id, "post", postId, reportReason)
    setReported(true); setShowReport(false)
  }

  const savePostEdit = async () => {
    const t = editText.trim()
    if (!t) return
    setSavingEdit(true); await updatePost(postId, t); setSavingEdit(false); setEditingPost(false); onRefresh()
  }
  const handleDeletePost = async () => {
    setShowMenu(false)
    if (!confirm("Delete this post permanently?")) return
    if (await deletePost(postId)) onRefresh()
  }
  const handlePin = async () => {
    setShowMenu(false)
    if (await togglePinPost(postId, !post.pinned)) onRefresh()
  }

  useEffect(() => {
    if (currentUser?.id) isPostSaved(currentUser.id, postId).then(setSaved)
  }, [currentUser?.id, postId])

  const handleSave = async () => {
    if (!currentUser?.id) return
    const { saved: now } = await toggleSavePost(currentUser.id, postId)
    setSaved(now)
  }

  const [reposted, setReposted] = useState(false)
  useEffect(() => { if (currentUser?.id) hasReposted(postId, currentUser.id).then(setReposted) }, [currentUser?.id, postId])

  const handleRepost = async () => {
    if (!currentUser?.id || reposting) return
    setReposting(true)
    if (reposted) {
      // تراجع عن إعادة النشر
      const ok = await undoRepost(postId, currentUser.id)
      setReposting(false)
      if (ok) { setReposted(false); setRepostMsg("↩ Repost removed"); onRefresh() }
    } else {
      const r = await repostPost(post, currentUser.id, currentUser.username)
      setReposting(false)
      if (r) { setReposted(true); setRepostMsg("✓ Reposted to your profile"); onRefresh() } else setRepostMsg("Failed to repost")
    }
    setTimeout(() => setRepostMsg(""), 2000)
  }

  const openComments = async () => {
    setShowComments(v => !v)
    if (!showComments) {
      const list = await getComments(postId)
      setComments(list)
    }
  }

  const submitComment = async () => {
    if (!currentUser || !commentText.trim()) return
    setCommentError("")
    const { comment, error } = await addComment({
      product_id: postId, user_id: currentUser.id!, username: currentUser.username,
      avatar_url: currentUser.avatar_url, text: commentText.trim(),
    })
    if (comment) { setComments(c => [comment, ...c]); setCommentText("") }
    else setCommentError(error || "Failed to comment")
  }

  const shareUrl = buildProductShareUrl(postId) // يُستخدَم نفس نمط الرابط الدقيق (سيُدعَم لاحقاً بمسار /post/[id] مخصص)

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Link href={`/u/${post.user_id}`} className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-sm font-black text-black overflow-hidden">
          {post.avatar_url ? <img src={post.avatar_url} alt="" className="h-full w-full object-cover" /> : post.username[0]?.toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold truncate flex items-center gap-1">
            {post.username}
            {/* الشارة حسب نوع الحساب الحقيقي: رسمي (أزرق) / مميّز (ذهبي) */}
            {post.account_type === "official"
              ? <BadgeCheck className="h-3.5 w-3.5 text-blue-400 shrink-0" />
              : post.account_type === "premium"
              ? <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              : post.is_official && <BadgeCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
          </p>
          {post.reposted_from_username && <p className="text-[10px] text-muted-foreground">Reposted from {post.reposted_from_username}</p>}
        </div>
        </Link>
        {/* المتابعة + جرس إشعارات منشورات الحساب — لغير المالك */}
        {!isOwner && onToggleFollow && currentUser && (
          <div className="flex items-center gap-1.5 shrink-0">
            {isFollowed && onToggleNotify && (
              <button onClick={() => onToggleNotify(String(post.user_id))} title="Post notifications"
                className={`flex h-7 w-7 items-center justify-center rounded-full border ${isNotified ? "border-amber-400/40 bg-amber-400/10 text-amber-400" : "border-border text-muted-foreground"}`}>
                {isNotified ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              </button>
            )}
            <button onClick={() => onToggleFollow(String(post.user_id))}
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors ${isFollowed ? "border border-border text-muted-foreground" : "bg-amber-400 text-black"}`}>
              {isFollowed ? "Following" : "Follow"}
            </button>
          </div>
        )}
        {post.pinned && <Pin className="h-3.5 w-3.5 text-amber-400" />}
        {isOwner && (
          <div className="relative shrink-0">
            <button onClick={() => setShowMenu(v => !v)} aria-label="Post options" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-secondary">
              <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 top-9 z-20 w-40 rounded-xl border border-border bg-card shadow-lg overflow-hidden">
                  {canEditText && (
                    <button onClick={() => { setShowMenu(false); setEditingPost(true) }} className="flex w-full items-center gap-2 px-3 py-2.5 text-[12px] hover:bg-secondary"><Edit3 className="h-3.5 w-3.5" />Edit</button>
                  )}
                  <button onClick={handlePin} className="flex w-full items-center gap-2 px-3 py-2.5 text-[12px] hover:bg-secondary"><Pin className="h-3.5 w-3.5" />{post.pinned ? "Unpin" : "Pin"}</button>
                  <button onClick={handleDeletePost} className="flex w-full items-center gap-2 px-3 py-2.5 text-[12px] text-red-400 hover:bg-secondary"><Trash2 className="h-3.5 w-3.5" />Delete</button>
                </div>
              </>
            )}
          </div>
        )}
        {/* بلاغ عن منشور — لغير المالك */}
        {!isOwner && currentUser && (
          <div className="relative shrink-0">
            <button onClick={() => setShowMenu(v => !v)} aria-label="Post options" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-secondary">
              <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 top-9 z-20 w-40 rounded-xl border border-border bg-card shadow-lg overflow-hidden">
                  <button onClick={() => { setShowMenu(false); setShowReport(true) }} className="flex w-full items-center gap-2 px-3 py-2.5 text-[12px] text-red-400 hover:bg-secondary"><AlertCircle className="h-3.5 w-3.5" />Report</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* نافذة البلاغ */}
      {showReport && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowReport(false)}>
          <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8 space-y-3" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-bold flex items-center gap-2"><AlertCircle className="h-4 w-4 text-red-400" />Report this post</p>
            <div className="space-y-1.5">
              {["Spam or scam", "Hate or harassment", "Nudity or sexual content", "Violence", "Misinformation", "Other"].map(r => (
                <button key={r} onClick={() => setReportReason(r)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left text-[13px] ${reportReason === r ? "border-amber-400/40 bg-amber-400/10 font-bold" : "border-border text-muted-foreground"}`}>{r}</button>
              ))}
            </div>
            <button onClick={submitReport} className="w-full rounded-xl bg-red-500 py-3 text-sm font-bold text-white">Submit report</button>
          </div>
        </div>
      )}
      {reported && <p className="px-3 pb-2 text-[11px] text-emerald-400">✓ Reported — our team will review it.</p>}

      <div className="px-3 pb-2">
        {editingPost && canEditText ? (
          <div className="space-y-2">
            <textarea value={editText} onChange={e => setEditText(e.target.value)} rows={3}
              className="w-full rounded-xl input-field px-3 py-2 text-[13px] resize-none" />
            <div className="flex gap-2">
              <button onClick={savePostEdit} disabled={savingEdit || !editText.trim()} className="rounded-lg bg-amber-400 px-3 py-1.5 text-[12px] font-bold text-black disabled:opacity-40">{savingEdit ? "Saving…" : "Save"}</button>
              <button onClick={() => { setEditingPost(false); setEditText(post.text || "") }} className="rounded-lg border border-border px-3 py-1.5 text-[12px] font-semibold">Cancel</button>
            </div>
          </div>
        ) : <>
        {post.type === "text" && <p className="text-[13px] whitespace-pre-wrap">{post.text}</p>}
        {post.type === "announcement" && <p className="text-[13px] whitespace-pre-wrap font-medium text-blue-300">{post.text}</p>}
        {post.type === "poll" && post.poll && <PollCard post={post} currentUserId={currentUser?.id} />}
        {post.type === "product_share" && post.product_snapshot && (
          <div className="rounded-xl border border-border bg-secondary/40 p-3 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-background text-2xl">{post.product_snapshot.image || "📦"}</div>
            <div className="min-w-0 flex-1">
              {post.text && <p className="text-[12px] mb-1">{post.text}</p>}
              <p className="text-[13px] font-bold truncate">{post.product_snapshot.name}</p>
              <p className="text-amber-400 font-black text-sm">{post.product_snapshot.price}π</p>
            </div>
          </div>
        )}
        </>}
      </div>

      <div className="flex items-center gap-1 px-2 py-2 border-t border-border">
        <button onClick={openComments} className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 hover:bg-secondary">
          <MessageCircle className="h-4 w-4 text-muted-foreground" />
          <span className="text-[11px] font-semibold">{comments.length || ""}</span>
        </button>
        <button onClick={handleRepost} disabled={reposting} title={reposted ? "Undo repost" : "Repost"}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 hover:bg-secondary disabled:opacity-40 ${reposted ? "text-emerald-400" : ""}`}>
          <Repeat2 className={`h-4 w-4 ${reposted ? "text-emerald-400" : "text-muted-foreground"}`} />
        </button>
        <button onClick={() => setShowShare(true)} className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 hover:bg-secondary">
          <Share2 className="h-4 w-4 text-muted-foreground" />
        </button>
        <button onClick={handleSave} className={`ml-auto flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors ${saved ? "text-amber-400" : "text-muted-foreground hover:bg-secondary"}`}>
          <Bookmark className="h-4 w-4" fill={saved ? "currentColor" : "none"} />
        </button>
      </div>
      {repostMsg && <p className="px-3 pb-2 text-[11px] text-emerald-400">{repostMsg}</p>}

      {showComments && (
        <div className="border-t border-border p-3">
          <CommentsThread threadId={postId} threadType="post" currentUser={currentUser} ownerId={String(post.user_id)} />
        </div>
      )}

      {showShare && <ShareModal url={shareUrl} title={post.text || `Check out this post from ${post.username} on Dabia`} onClose={() => setShowShare(false)} />}
    </div>
  )
}

function CreatePostModal({ onClose, onCreated, user, defaultMode }: { onClose: () => void; onCreated: () => void; user: DBUser; defaultMode?: "text" | "announce" | "poll" }) {
  useCloseOnBack(onClose)
  const [mode, setMode] = useState<"text" | "announce" | "poll">(defaultMode || "text")
  const [text, setText] = useState("")
  const [question, setQuestion] = useState("")
  const [options, setOptions] = useState(["", ""])
  const [posting, setPosting] = useState(false)
  const isOfficial = user.role === "company" || user.role === "factory"

  const submit = async () => {
    setPosting(true)
    try {
      if (mode === "text" && text.trim()) {
        const post = await createTextPost(user.id!, user.username, text.trim(), user.avatar_url, isOfficial)
        if (post?.id) await processMentions(text, user.id!, user.username, post.id)
      } else if (mode === "announce" && text.trim()) {
        await createAnnouncement(user.id!, user.store_name || user.username, text.trim(), false)
      } else if (mode === "poll" && question.trim() && options.filter(o => o.trim()).length >= 2) {
        await createPoll(user.id!, user.username, question.trim(), options.filter(o => o.trim()))
      }
      onCreated(); onClose()
    } finally { setPosting(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-bold flex items-center gap-2">
            {mode === "announce" ? <><Megaphone className="h-4 w-4 text-blue-400" />Announcement</> : <>Create Post</>}
          </p>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="mb-3 flex gap-1.5">
          <button onClick={() => setMode("text")} className={`flex-1 rounded-xl py-2 text-[11px] font-bold ${mode === "text" ? "bg-amber-400 text-black" : "border border-border text-muted-foreground"}`}>Post</button>
          <button onClick={() => setMode("announce")} className={`flex-1 rounded-xl py-2 text-[11px] font-bold ${mode === "announce" ? "bg-blue-500 text-white" : "border border-border text-muted-foreground"}`}>Announce</button>
          <button onClick={() => setMode("poll")} className={`flex-1 rounded-xl py-2 text-[11px] font-bold ${mode === "poll" ? "bg-amber-400 text-black" : "border border-border text-muted-foreground"}`}>Poll</button>
        </div>
        {mode === "text" && (
          <textarea value={text} onChange={e => setText(e.target.value)} rows={4} placeholder="Share something... use @username to mention"
            className="w-full rounded-xl input-field p-3 text-sm" autoFocus />
        )}
        {mode === "announce" && (
          <textarea value={text} onChange={e => setText(e.target.value)} rows={4} placeholder="Write your announcement..."
            className="w-full rounded-xl input-field p-3 text-sm border-blue-400/30 focus:border-blue-400" autoFocus />
        )}
        {mode === "poll" && (
          <div className="space-y-2">
            <input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Ask a question..."
              className="w-full rounded-xl input-field p-3 text-sm" autoFocus />
            {options.map((o, i) => (
              <input key={i} value={o} onChange={e => setOptions(opts => opts.map((x, j) => j === i ? e.target.value : x))} placeholder={`Option ${i + 1}`}
                className="w-full rounded-xl input-field p-2.5 text-[13px]" />
            ))}
            {options.length < 4 && <button onClick={() => setOptions(o => [...o, ""])} className="text-[11px] text-amber-400 font-semibold">+ Add option</button>}
          </div>
        )}
        <button onClick={submit} disabled={posting || (mode !== "poll" && !text.trim()) || (mode === "poll" && (!question.trim() || options.filter(o => o.trim()).length < 2))}
          className={`mt-3 w-full rounded-2xl py-3 text-sm font-bold disabled:opacity-40 ${mode === "announce" ? "bg-blue-500 text-white" : "bg-amber-400 text-black"}`}>
          {posting ? "Posting…" : mode === "announce" ? "Post Announcement" : "Post"}
        </button>
      </div>
    </div>
  )
}

function TikTokPostSlide({ post, currentUser, isFollowed, onToggleFollow, onRefresh, onOpenProduct }: {
  post: DBPost
  currentUser: DBUser | null
  isFollowed: boolean
  onToggleFollow: (id: string) => void
  onRefresh: () => void
  onOpenProduct: (productId: string) => void
}) {
  const [liked, setLiked] = useState(false)
  const [likeCount, setLikeCount] = useState(0)
  const [saved, setSaved] = useState(false)
  const [shareCount, setShareCount] = useState(0)
  const [commentCount, setCommentCount] = useState(0)
  const [showComments, setShowComments] = useState(false)
  const [reposted, setReposted] = useState(false)
  const [reposting, setReposting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadDone, setDownloadDone] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const [optionBusy, setOptionBusy] = useState(false)
  const postId = String(post.id)
  // Same id, or the same Pi username on an older account of yours. This only
  // decides which menu to draw; the server decides who owns the post.
  const isMine = !!currentUser && (String(post.user_id) === String(currentUser.id)
    || (!!currentUser.pi_uid && post.username === currentUser.username))
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState(post.text || "")
  const [optionError, setOptionError] = useState("")

  useEffect(() => {
    getPostLikeCount(postId).then(setLikeCount)
    getPostShareCount(postId).then(setShareCount)
    getPostCommentCount(postId).then(setCommentCount)
    if (currentUser?.id) {
      isPostLikedByUser(currentUser.id, postId).then(setLiked)
      isPostSaved(currentUser.id, postId).then(setSaved)
      hasReposted(postId, currentUser.id).then(setReposted)
    }
  }, [postId, currentUser?.id])

  const handleLike = async () => {
    if (!currentUser?.id) return
    setLiked(v => !v)
    setLikeCount(c => liked ? Math.max(0, c - 1) : c + 1)
    await togglePostLike(currentUser.id, postId)
  }

  const handleSave = async () => {
    if (!currentUser?.id) return
    const { saved: nowSaved } = await toggleSavePost(currentUser.id, postId)
    setSaved(nowSaved)
  }

  const handleRepost = async () => {
    if (!currentUser?.id || reposting) return
    setReposting(true)
    if (reposted) { await undoRepost(currentUser.id, postId); setReposted(false) }
    else { await repostPost(post, currentUser.id, currentUser.username || ''); setReposted(true); onRefresh() }
    setReposting(false)
  }

  const handleShare = async () => {
    const url = `${window.location.origin}/?post=${post.id}`
    try { await (navigator as any).share({ url, title: post.text || "Check this out on Dabia" }) } catch {
      try { await navigator.clipboard.writeText(url) } catch {}
    }
    recordPostShare(postId, currentUser?.id)
    setShareCount(c => c + 1)
  }

  const handleDownload = async () => {
    if (downloading) return
    const rawImg = post.product_snapshot?.image
    const imageUrl = rawImg?.startsWith("http") ? rawImg : null
    if (imageUrl) {
      setDownloading(true)
      try {
        const res = await fetch(imageUrl)
        const blob = await res.blob()
        const blobUrl = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = blobUrl
        a.download = `dabia-${postId}.jpg`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
        setDownloadDone(true)
        setTimeout(() => setDownloadDone(false), 2500)
      } catch {
        window.open(imageUrl, "_blank")
      } finally {
        setDownloading(false)
      }
    } else {
      // لا توجد صورة — انسخ رابط المنشور
      const url = `${window.location.origin}/?post=${post.id}`
      try { await navigator.clipboard.writeText(url) } catch {}
      setDownloadDone(true)
      setTimeout(() => setDownloadDone(false), 2500)
    }
  }

  const NOT_SAVED = "That did not go through. Open Dabia in Pi Browser, sign in, and try again."
  const runOption = async (job: () => Promise<boolean>) => {
    if (!currentUser?.id || optionBusy) return
    setOptionBusy(true); setOptionError("")
    const ok = await job()
    setOptionBusy(false)
    if (!ok) { setOptionError(NOT_SAVED); return }
    setEditing(false); setShowOptions(false); onRefresh()
  }
  const handleDeletePost = () => {
    if (confirm("Delete this post?")) runOption(() => deletePost(postId))
  }
  const handlePinPost = () => runOption(() => togglePinPost(postId, !post.pinned))
  const handleSaveEdit = () => runOption(() => updatePost(postId, editText.trim()))

  const handleReport = async () => {
    if (!currentUser?.id || optionBusy) return
    setOptionBusy(true)
    await reportContent(postId, "post", currentUser.id, "Reported from social feed")
    setOptionBusy(false)
    setShowOptions(false)
    alert("Report submitted — thank you.")
  }

  const bg = post.product_snapshot?.image?.startsWith("http") ? post.product_snapshot.image
    : post.type === "announcement" ? null : null

  const typeColor = post.type === "announcement" ? "bg-blue-500" : post.type === "poll" ? "bg-teal-500" : null

  return (
    <div className="relative overflow-hidden bg-zinc-950" style={{ height: "100svh", maxHeight: "100%", scrollSnapAlign: "start" }}>
      {/* Background image */}
      {bg
        ? <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        : <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black" />}

      {/* Gradient overlay — stronger at bottom for readability */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/20 to-black/50 pointer-events-none" />

      {/* ── RIGHT SIDEBAR ACTIONS ───────────────────────────────────────────── */}
      <div className="absolute right-3 z-10 flex flex-col items-center gap-4" style={{ bottom: "80px" }}>

        {/* Avatar + Follow button */}
        <div className="flex flex-col items-center gap-1.5">
          <Link href={`/u/${post.user_id}`} className="block">
            <div className="h-12 w-12 rounded-full border-2 border-white overflow-hidden bg-zinc-800 shadow-lg">
              {post.avatar_url
                ? <img src={post.avatar_url} alt={post.username} className="h-full w-full object-cover" loading="lazy" />
                : <span className="flex h-full w-full items-center justify-center text-base font-black text-white">{(post.username || "U")[0]?.toUpperCase()}</span>}
            </div>
          </Link>
          {!isMine && (
            <button onClick={() => onToggleFollow(String(post.user_id))}
              className={`flex items-center gap-0.5 rounded-full px-2.5 py-1 text-[10px] font-black shadow-md active:scale-90 transition-all ${isFollowed ? "bg-white/20 text-white border border-white/30" : "bg-amber-400 text-black"}`}>
              {isFollowed ? <><CheckCheck className="h-2.5 w-2.5" /> Following</> : <><Plus className="h-2.5 w-2.5" /> Follow</>}
            </button>
          )}
        </div>

        {/* Like */}
        <div className="flex flex-col items-center gap-0.5">
          <button onClick={handleLike}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm active:scale-90 transition-transform shadow-md">
            <Heart className={`h-6 w-6 transition-all ${liked ? "fill-red-500 text-red-500 scale-110" : "text-white"}`} />
          </button>
          <span className="text-[11px] font-bold text-white drop-shadow-md">{fmtNum(likeCount) || "0"}</span>
        </div>

        {/* Comments */}
        <div className="flex flex-col items-center gap-0.5">
          <button onClick={() => setShowComments(true)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm active:scale-90 transition-transform shadow-md">
            <MessageCircle className="h-6 w-6 text-white" />
          </button>
          <span className="text-[11px] font-bold text-white drop-shadow-md">{fmtNum(commentCount) || "0"}</span>
        </div>

        {/* Repost */}
        <div className="flex flex-col items-center gap-0.5">
          <button onClick={handleRepost} disabled={reposting}
            className={`flex h-12 w-12 items-center justify-center rounded-full backdrop-blur-sm active:scale-90 transition-transform shadow-md ${reposted ? "bg-emerald-500/40" : "bg-black/30"}`}>
            <Repeat2 className={`h-6 w-6 ${reposted ? "text-emerald-400" : "text-white"}`} />
          </button>
        </div>

        {/* Save */}
        <div className="flex flex-col items-center gap-0.5">
          <button onClick={handleSave}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm active:scale-90 transition-transform shadow-md">
            <Bookmark className={`h-6 w-6 transition-all ${saved ? "fill-amber-400 text-amber-400" : "text-white"}`} />
          </button>
        </div>

        {/* Download */}
        <div className="flex flex-col items-center gap-0.5">
          <button onClick={handleDownload} disabled={downloading}
            className={`flex h-12 w-12 items-center justify-center rounded-full backdrop-blur-sm active:scale-90 transition-transform shadow-md ${downloadDone ? "bg-emerald-500/40" : "bg-black/30"}`}>
            {downloading
              ? <Loader2 className="h-5 w-5 text-white animate-spin" />
              : <Download className={`h-6 w-6 transition-all ${downloadDone ? "text-emerald-400" : "text-white"}`} />}
          </button>
        </div>

        {/* Share */}
        <div className="flex flex-col items-center gap-0.5">
          <button onClick={handleShare}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm active:scale-90 transition-transform shadow-md">
            <Share2 className="h-6 w-6 text-white" />
          </button>
          {shareCount > 0 && <span className="text-[11px] font-bold text-white drop-shadow-md">{fmtNum(shareCount)}</span>}
        </div>
      </div>

      {/* ── BOTTOM INFO SECTION ─────────────────────────────────────────────── */}
      <div className="absolute inset-x-0 z-10 px-4 space-y-2.5" style={{ bottom: "80px", paddingRight: "72px" }}>

        {/* Post type badge */}
        {typeColor && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black text-white ${typeColor}`}>
            {post.type === "announcement" ? <><Megaphone className="h-2.5 w-2.5" />Announcement</> : <><BarChart3 className="h-2.5 w-2.5" />Poll</>}
          </span>
        )}

        {/* Username row — click → profile */}
        <Link href={`/u/${post.user_id}`} className="block">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-black text-white drop-shadow-md leading-none">@{post.username}</span>
            {post.account_type === "official" && <BadgeCheck className="h-4 w-4 text-blue-400 shrink-0" />}
            {post.account_type === "premium" && <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
          </div>
        </Link>

        {/* Caption */}
        {post.text && (
          <p className="text-[13px] text-white/90 leading-relaxed line-clamp-3 drop-shadow-md">{post.text}</p>
        )}

        {/* Product card — click → open product detail */}
        {post.product_snapshot && post.product_id && (
          <button onClick={() => onOpenProduct(String(post.product_id))}
            className="w-full flex items-center gap-3 rounded-2xl bg-white/12 backdrop-blur-md px-3 py-2.5 border border-white/15 active:bg-white/20 transition-colors text-left shadow-lg">
            <div className="h-10 w-10 rounded-xl overflow-hidden bg-zinc-800 flex items-center justify-center text-xl shrink-0 border border-white/10">
              {post.product_snapshot.image?.startsWith("http")
                ? <img src={post.product_snapshot.image} alt="" className="h-full w-full object-cover" loading="lazy" />
                : (post.product_snapshot.image || "📦")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-bold text-white truncate">{post.product_snapshot.name}</p>
              <p className="text-[13px] font-black text-amber-400">{post.product_snapshot.price}π</p>
            </div>
            <div className="flex items-center gap-1 shrink-0 rounded-xl bg-amber-400 px-2.5 py-1">
              <ShoppingCart className="h-3 w-3 text-black" />
              <span className="text-[10px] font-black text-black">Buy</span>
            </div>
          </button>
        )}

        {/* Poll */}
        {post.poll && <PollCard post={post} currentUserId={currentUser?.id} />}

        {/* Time + music bar */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="flex items-end gap-0.5 h-3">
              {[3,5,4,6,3,5,2,4].map((h, i) => (
                <div key={i} className="w-0.5 rounded-full bg-white/40 animate-pulse" style={{ height: `${h}px`, animationDelay: `${i * 0.1}s` }} />
              ))}
            </div>
            <span className="text-[10px] text-white/50 truncate">Dabia · {post.created_at ? new Date(post.created_at).toLocaleDateString() : ""}</span>
          </div>
        </div>
      </div>

      {/* ── TOP-RIGHT MORE OPTIONS BUTTON ───────────────────────────────────── */}
      <button onClick={() => setShowOptions(true)}
        className="absolute top-safe right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm active:scale-90 transition-transform shadow-md mt-16">
        <MoreHorizontal className="h-5 w-5 text-white" />
      </button>

      {/* ── OPTIONS SHEET ───────────────────────────────────────────────────── */}
      {showOptions && (
        <div className="absolute inset-0 z-30 flex items-end" onClick={() => setShowOptions(false)}>
          <div className="w-full rounded-t-3xl bg-zinc-900/98 backdrop-blur-xl border-t border-white/10 shadow-2xl pb-safe" onClick={e => e.stopPropagation()}>
            <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-white/20 mb-4" />
            {optionError && <p role="alert" className="mx-5 mb-2 rounded-xl bg-red-500/15 px-3 py-2 text-[12px] text-red-300">{optionError}</p>}
            {isMine && editing ? (
              <div className="px-5 pb-2 space-y-3">
                <textarea value={editText} onChange={e => setEditText(e.target.value)} rows={4} maxLength={5000} autoFocus
                  aria-label="Post text" placeholder="Write something about this post…"
                  className="w-full rounded-xl border border-white/15 bg-white/10 p-3 text-sm text-white placeholder:text-white/40" />
                <button onClick={handleSaveEdit} disabled={optionBusy || editText.trim() === (post.text || "").trim()}
                  className="w-full rounded-xl bg-amber-400 py-3 text-sm font-bold text-black disabled:opacity-40">
                  {optionBusy ? "Saving…" : "Save changes"}
                </button>
              </div>
            ) : isMine ? (
              <>
                <button onClick={() => { setEditText(post.text || ""); setEditing(true) }} disabled={optionBusy}
                  className="flex w-full items-center gap-3 px-5 py-3.5 text-sm font-medium text-white hover:bg-white/5 active:bg-white/10">
                  <Edit3 className="h-4.5 w-4.5 text-amber-400 shrink-0" />Edit Post
                </button>
                <button onClick={handlePinPost} disabled={optionBusy}
                  className="flex w-full items-center gap-3 px-5 py-3.5 text-sm font-medium text-white hover:bg-white/5 active:bg-white/10">
                  <Pin className="h-4.5 w-4.5 text-amber-400 shrink-0" />
                  {post.pinned ? "Unpin Post" : "Pin to Profile"}
                </button>
                <button onClick={handleDeletePost} disabled={optionBusy}
                  className="flex w-full items-center gap-3 px-5 py-3.5 text-sm font-medium text-red-400 hover:bg-white/5 active:bg-white/10">
                  <Trash2 className="h-4.5 w-4.5 shrink-0" />Delete Post
                </button>
              </>
            ) : (
              <button onClick={handleReport} disabled={optionBusy}
                className="flex w-full items-center gap-3 px-5 py-3.5 text-sm font-medium text-red-400 hover:bg-white/5 active:bg-white/10">
                <AlertCircle className="h-4.5 w-4.5 shrink-0" />Report Post
              </button>
            )}
            <button onClick={() => { setShowOptions(false); setEditing(false); setOptionError("") }}
              className="flex w-full items-center justify-center py-3.5 text-sm font-bold text-white/50 border-t border-white/10 mt-1 mb-1">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── COMMENTS SHEET ──────────────────────────────────────────────────── */}
      {showComments && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl border-t border-white/10 bg-zinc-950/97 backdrop-blur-xl shadow-2xl" style={{ maxHeight: "70%" }}>
          <div className="flex items-center justify-between shrink-0 px-4 py-3 border-b border-white/10">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-amber-400" />Comments
              {commentCount > 0 && <span className="text-[11px] text-white/50">({commentCount})</span>}
            </p>
            <button onClick={() => setShowComments(false)} className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10">
              <X className="h-3.5 w-3.5 text-white" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <CommentsThread threadId={postId} threadType="post" currentUser={currentUser} ownerId={String(post.user_id)} />
          </div>
        </div>
      )}
    </div>
  )
}

function SocialTab() {
  const { user } = useUserAuth()
  const [scope, setScope] = useState<"foryou" | "following">("foryou")
  const [posts, setPosts] = useState<DBPost[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set())
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)

  const { data: liveData } = useSWR("dabia-social-live", () => getLiveStreams(), { refreshInterval: 20000 })
  const liveStreams = liveData ?? []
  const [activeStream, setActiveStream] = useState<DBLiveStream | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    getSocialFeed(scope, user?.id).then(setPosts).finally(() => setLoading(false))
    if (user?.id) getFollowing(user.id, user.id).then(list => {
      setFollowingSet(new Set(list.map(p => p.user_id)))
    })
  }, [scope, user?.id])
  useEffect(() => { load() }, [load])

  // auto-post-trending used to be fired from here, on every mount of the
  // Social tab. It is a maintenance job: it writes to the feed in bulk with
  // the service-role key. Firing it from a page mount meant every visitor who
  // opened Social kicked off a server-side bulk write, and every signed-out
  // visitor generated a guaranteed-to-fail request (401 once CRON_SECRET is
  // set). It now runs on a schedule instead — see "crons" in vercel.json,
  // where Vercel supplies CRON_SECRET as the bearer token the route expects.

  const toggleFollow = useCallback(async (authorId: string) => {
    if (!user?.id) return
    const following = followingSet.has(authorId)
    setFollowingSet(prev => { const n = new Set(prev); following ? n.delete(authorId) : n.add(authorId); return n })
    if (following) await unfollowUser(user.id, authorId)
    else await followUser(user.id, authorId)
    if (scope === "following") load()
  }, [user?.id, followingSet, scope, load])

  const handleOpenProduct = useCallback(async (productId: string) => {
    const p = await getProductById(productId)
    if (p) setSelectedProduct(dbProductToProduct(p))
  }, [])

  if (activeStream) return <LiveStreamRoom stream={activeStream} user={user} onClose={() => setActiveStream(null)} />

  return (
    <div className="relative flex flex-col h-full bg-black">
      {/* Top overlay: LIVE pill + For You/Following tabs + Create button */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3">
        <div className="pointer-events-auto">
          {liveStreams.length > 0 && (
            <button onClick={() => setActiveStream(liveStreams[0])}
              className="flex items-center gap-1.5 rounded-full bg-red-500/90 px-2.5 py-1 backdrop-blur-sm active:scale-95">
              <Radio className="h-3 w-3 text-white" />
              <span className="text-[11px] font-black text-white">LIVE</span>
            </button>
          )}
        </div>
        <div className="pointer-events-auto flex items-center gap-6">
          {(["foryou", "following"] as const).map(s => (
            <button key={s} onClick={() => setScope(s)}
              className={`text-[14px] font-black drop-shadow-lg transition-colors ${scope === s ? "text-white border-b-2 border-white pb-0.5" : "text-white/50"}`}>
              {s === "foryou" ? "For You" : "Following"}
            </button>
          ))}
        </div>
        <button onClick={() => user && setShowCreate(true)} className="pointer-events-auto active:scale-90 transition-transform">
          <Plus className="h-5 w-5 text-white drop-shadow-lg" />
        </button>
      </div>

      {/* Snap-scroll feed — كل شريحة تملأ الحاوية بالضبط */}
      <div className="flex-1 overflow-y-scroll no-scrollbar" style={{ scrollSnapType: "y mandatory", minHeight: 0 }}>
        {loading ? (
          <div className="flex items-center justify-center" style={{ height: "100%" }}>
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          </div>
        ) : posts.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 text-center px-8" style={{ height: "100%" }}>
            <Users2 className="h-12 w-12 text-white/20" />
            <p className="text-sm text-white/50 font-medium">
              {scope === "following" ? "Follow people to see their posts" : "No posts yet — be the first!"}
            </p>
            {user && (
              <button onClick={() => setShowCreate(true)} className="rounded-2xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-black active:scale-95">
                Create Post
              </button>
            )}
          </div>
        ) : (
          posts.map(post => (
            <TikTokPostSlide key={post.id} post={post} currentUser={user}
              isFollowed={followingSet.has(String(post.user_id))} onToggleFollow={toggleFollow}
              onRefresh={load} onOpenProduct={handleOpenProduct} />
          ))
        )}
      </div>

      {showCreate && user && <CreatePostModal onClose={() => setShowCreate(false)} onCreated={load} user={user} />}
      {selectedProduct && <ProductDetail product={selectedProduct} onClose={() => setSelectedProduct(null)} />}
    </div>
  )
}

// GeoPermissionBanner أُزيل — تُفعَّل صلاحية GPS تلقائياً من DabiaApp عند أول دخول

// ─── منتقي الموقع لـ "Near You" — مثل Facebook Marketplace ──────────────────
function NearLocationModal({ current, userId, onSelect, onClose }: {
  current: string; userId?: string; onSelect: (loc: string) => void; onClose: () => void
}) {
  useCloseOnBack(onClose)
  const [query, setQuery] = useState("")
  const [gpsLoading, setGpsLoading] = useState(false)
  const filtered = COUNTRIES.filter(c =>
    c.name.toLowerCase().includes(query.toLowerCase()) && query.length > 0
  ).slice(0, 8)

  const useGPS = async () => {
    if (!userId) return
    setGpsLoading(true)
    await requestBrowserGeo(userId, (country) => { onSelect(country); onClose() })
    setGpsLoading(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-slide-up">
      <header className="sticky top-0 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur shrink-0">
        <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95"><X className="h-4 w-4" /></button>
        <p className="text-sm font-black flex-1">Near You — Choose Location</p>
      </header>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* GPS button */}
        <button onClick={useGPS} disabled={gpsLoading}
          className="w-full flex items-center gap-3 rounded-2xl border border-blue-400/25 bg-blue-400/8 px-4 py-3.5 text-left active:scale-[0.99] disabled:opacity-50">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-400/15 shrink-0">
            {gpsLoading ? <Loader2 className="h-5 w-5 text-blue-400 animate-spin" /> : <Navigation className="h-5 w-5 text-blue-400" />}
          </div>
          <div>
            <p className="text-[13px] font-bold">Use my current location</p>
            <p className="text-[11px] text-muted-foreground">Detect automatically via GPS</p>
          </div>
        </button>

        {/* Search input */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            type="text" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Type a country…"
            className="w-full rounded-xl input-field pl-9 pr-3 py-2.5 text-sm"
            autoFocus
          />
        </div>

        {/* Results */}
        {filtered.length > 0 && (
          <div className="rounded-2xl border border-border overflow-hidden">
            {filtered.map((c, i) => (
              <button key={c.code} onClick={() => { onSelect(c.name); onClose() }}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/50 active:bg-secondary ${i > 0 ? "border-t border-border" : ""}`}>
                <span className="text-2xl">{c.flag}</span>
                <div className="flex-1">
                  <p className="text-[13px] font-semibold">{c.name}</p>
                </div>
                {c.name === current && <span className="text-amber-400 font-bold text-[11px]">Current</span>}
              </button>
            ))}
          </div>
        )}

        {current && (
          <div>
            <p className="text-[11px] text-muted-foreground mb-2 font-semibold">Current selection</p>
            <div className="flex items-center gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-3">
              <span className="text-2xl">{getCountryFlag(current) || "📍"}</span>
              <p className="text-[13px] font-bold">{current}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// عدّاد تنازلي حيّ لعرض محدود — يتحدّث كل ثانية
function DealCountdown({ endsAt }: { endsAt: string }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick(x => x + 1), 1000)
    return () => clearInterval(t)
  }, [])
  const ms = new Date(endsAt).getTime() - Date.now()
  if (ms <= 0) return null
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000)
  const label = h >= 48 ? `${Math.floor(h / 24)}d ${h % 24}h` : h > 0 ? `${h}h ${m}m` : `${m}m ${sec}s`
  return <span className="tabular-nums">{label}</span>
}

function HomeTab() {
  const [category, setCategory] = useState("All")
  const [sort, setSort]         = useState<SortKey>("smart")
  const [selected, setSelectedRaw] = useState<Product | null>(null)
  const scrollBack = useRef(0)
  const setSelected = useCallback((p: Product | null) => {
    if (p) {
      scrollBack.current = window.scrollY
      // زرّ الرجوع يجعل المتصفّح يستعيد موضعاً حفظه هو (أعلى الصفحة) بعد استعادتنا.
      try { history.scrollRestoration = "manual" } catch {}
    }
    setSelectedRaw(p)
  }, [])
  const isOpen = !!selected
  useLayoutEffect(() => { window.scrollTo({ top: isOpen ? 0 : scrollBack.current, behavior: "instant" }) }, [isOpen])
  const [showNearPicker, setShowNearPicker] = useState(false)
  const catalogue               = useCatalogue(category, sort, HOME_PAGE)
  const { user: homeUser }      = useUserAuth()

  // موقع "Near You" — يُحفظ في localStorage لتجاوز إعداد الحساب
  const [nearLocation, setNearLocation] = useState<string>(() => {
    if (typeof window === 'undefined') return ""
    try { return localStorage.getItem('dabia_near_loc') || "" } catch { return "" }
  })
  const effectiveNearLocation = nearLocation || homeUser?.country || ""

  const saveNearLocation = (loc: string) => {
    setNearLocation(loc)
    try { localStorage.setItem('dabia_near_loc', loc) } catch {}
  }

  // العروض النشطة — مؤجّلة ثانيتان لتسريع أول عرض للمنتجات
  const [dealsReady, setDealsReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setDealsReady(true), 2000); return () => clearTimeout(t) }, [])
  const { data: dealsData } = useSWR<Product[]>(dealsReady ? "dabia-active-deals" : null,
    async () => (await getActiveDeals(12)).map(dbProductToProduct),
    { refreshInterval: 120000 })
  const deals = dealsData ?? []

  // توصيات شخصية — مؤجّلة ثلاث ثوانٍ
  const [recsReady, setRecsReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setRecsReady(true), 3000); return () => clearTimeout(t) }, [])
  const { data: recData } = useSWR<Product[]>(
    recsReady ? (homeUser?.id ? `dabia-recs-${homeUser.id}` : "dabia-recs-anon") : null,
    async () => (await getRecommendations(homeUser?.id, 12)).map(dbProductToProduct),
    { refreshInterval: 180000 })
  const recs = recData ?? []

  // منتجات قريبة — تُصفَّى حسب بلد البائع (موقع المستخدم أو اختياره اليدوي)
  const { data: nearbyData } = useSWR<Product[]>(
    effectiveNearLocation ? `dabia-nearby-${effectiveNearLocation}` : null,
    async () => (await getProductsByCountry(effectiveNearLocation, 10)).map(dbProductToProduct),
    { refreshInterval: 300000 })
  const nearbyProducts = nearbyData ?? []

  const categories  = ["All", "Electronics", "Fashion", "Accessories", "Home", "Health", "Art"]
  const sortOptions: { key: SortKey; label: string }[] = [
    { key: "smart", label: "Smart" }, { key: "price", label: "Price" },
    { key: "rating", label: "Rating" }, { key: "distance", label: "Nearby" },
  ]

  // أثناء عرض المنتج تُخفى الشبكة ولا تُزال، فيبقى ما حُمِّل، ويعود المستخدم إلى
  // موضعه. لا تُترك ظاهرة: صفحة المنتج تأخذ ارتفاع الحاوية، فكان شريط الإغلاق
  // وزرّ الشراء يخرجان من الشاشة.
  return (<>
    <div className={selected ? "hidden" : "space-y-3 pb-6"}>
      {/* Greeting strip — minimal, no clutter */}
      <div className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-base font-black leading-none">{greeting()}</h1>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Best prices across Pi Network</p>
        </div>
        <span className="flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/8 px-2.5 py-1 text-[10px] font-bold text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden />
          Live
        </span>
      </div>

      {/* Category strip */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar -mx-4 px-4">
        {categories.map(c => (
          <button key={c} onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${category === c ? "btn-primary text-black" : "border border-border bg-secondary/40 text-muted-foreground hover:border-amber-400/30"}`}>
            {categoryLabel(c)}
          </button>
        ))}
      </div>

      {/* Deals & Offers — تخفيضات وعروض محدودة يضبطها التجار، تظهر تلقائياً */}
      {deals.length > 0 && (
        <section className="space-y-2">
          <p className="text-xs font-bold flex items-center gap-2">
            <Tag className="h-3.5 w-3.5 text-emerald-400" />Deals &amp; Offers
            <span className="text-[9px] font-normal text-muted-foreground">live from sellers</span>
          </p>
          <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar -mx-4 px-4">
            {deals.map(d => (
              <button key={`deal-${d.id}`} onClick={() => setSelected(d)}
                className="shrink-0 w-32 rounded-2xl border border-emerald-400/20 bg-card p-2 text-left space-y-1.5 active:scale-95 transition-transform">
                <div className="relative h-20 w-full overflow-hidden rounded-xl bg-secondary">
                  <ProductMedia src={d.image} alt={d.name} className="h-full w-full object-cover" emojiClassName="text-3xl" />
                  {d.originalPrice && (
                    <span className="absolute top-1 left-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                      -{Math.round((1 - d.price / d.originalPrice) * 100)}%
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-bold leading-tight line-clamp-2">{d.name}</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-[12px] font-black text-amber-400">{fmtPi(d.price)}</span>
                  {d.originalPrice && <span className="text-[9px] text-muted-foreground line-through">{fmtPi(d.originalPrice)}</span>}
                </div>
                {d.dealEndsAt && (
                  <p className="flex items-center gap-1 text-[9px] font-bold text-red-400">
                    <Clock className="h-2.5 w-2.5" />{d.dealLabel || "Limited"} · <DealCountdown endsAt={d.dealEndsAt} />
                  </p>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* For You — توصيات شخصية بمحرّك خوارزمي حقيقي (محتوى + تراند) */}
      {category === "All" && recs.length > 0 && (
        <section className="space-y-2">
          <p className="text-xs font-bold flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />For You
            <span className="text-[9px] font-normal text-muted-foreground">{homeUser ? "picked from your activity" : "trending picks"}</span>
          </p>
          <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar -mx-4 px-4">
            {recs.map(r => (
              <button key={`rec-${r.id}`} onClick={() => setSelected(r)}
                className="shrink-0 w-32 rounded-2xl border border-amber-400/20 bg-card p-2 text-left space-y-1.5 active:scale-95 transition-transform">
                <div className="relative h-20 w-full overflow-hidden rounded-xl bg-secondary">
                  <ProductMedia src={r.image} alt={r.name} className="h-full w-full object-cover" emojiClassName="text-3xl" />
                  {r.sellerAccountType === "official" && <span className="absolute top-1 left-1 rounded-full bg-blue-500 px-1.5 py-0.5 text-[8px] font-black text-white">Official</span>}
                </div>
                <p className="text-[11px] font-bold leading-tight line-clamp-2">{r.name}</p>
                <span className="text-[12px] font-black text-amber-400">{fmtPi(r.price)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Near You — منتجات وخدمات من نفس بلد المستخدم أو الموقع المختار */}
      {category === "All" && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-blue-400" />Near You
              {effectiveNearLocation && (
                <span className="text-[9px] font-normal text-muted-foreground">
                  {getCountryFlag(effectiveNearLocation)} {effectiveNearLocation}
                </span>
              )}
            </p>
            <button onClick={() => setShowNearPicker(true)}
              className="flex items-center gap-1 rounded-full border border-blue-400/25 bg-blue-400/8 px-2.5 py-1 text-[10px] font-bold text-blue-400 active:scale-95">
              <ChevronDown className="h-3 w-3" />Change
            </button>
          </div>
          {nearbyProducts.length > 0 ? (
            <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar -mx-4 px-4">
              {nearbyProducts.map(r => (
                <button key={`near-${r.id}`} onClick={() => setSelected(r)}
                  className="shrink-0 w-32 rounded-2xl border border-blue-400/20 bg-card p-2 text-left space-y-1.5 active:scale-95 transition-transform">
                  <div className="relative h-20 w-full overflow-hidden rounded-xl bg-secondary">
                    <ProductMedia src={r.image} alt={r.name} className="h-full w-full object-cover" emojiClassName="text-3xl" />
                    {r.sellerCountry && (
                      <span className="absolute bottom-1 right-1 text-sm">{getCountryFlag(r.sellerCountry)}</span>
                    )}
                  </div>
                  <p className="text-[11px] font-bold leading-tight line-clamp-2">{r.name}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-black text-amber-400">{fmtPi(r.price)}</span>
                    {r.reviewCount > 0 && <span className="text-[9px] text-muted-foreground">★{r.rating}</span>}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <button onClick={() => setShowNearPicker(true)}
              className="w-full flex items-center justify-center gap-2 rounded-2xl border border-dashed border-blue-400/25 py-5 text-[12px] text-blue-400 font-semibold active:scale-[0.99]">
              <MapPin className="h-4 w-4" />Set your location to see nearby listings
            </button>
          )}
        </section>
      )}

      {/* Controls row */}
      <div className="flex items-center gap-2">
        {/* Stops filling the row once there is room to spare: four tabs spread
            across 1280px read as four separate controls, not one switch. */}
        <div className="flex flex-1 lg:flex-none rounded-xl border border-border bg-secondary/30 p-0.5 gap-0.5">
          {sortOptions.map(s => (
            <button key={s.key} onClick={() => setSort(s.key)}
              className={`flex-1 lg:flex-none lg:px-5 rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition-all ${sort === s.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="hidden lg:block flex-1" />
      </div>

      {/* Authenticity bar — minimal, always visible */}
      <div className="flex items-center gap-2 rounded-xl border border-emerald-400/15 bg-emerald-400/5 px-3 py-2">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        <p className="flex-1 text-[10px] text-foreground/75">
          Every payment is held in escrow until you confirm the item arrived
        </p>
        {catalogue.pages > 0 && <span className="shrink-0 text-[10px] font-bold text-emerald-400">{`${catalogue.items.length}${catalogue.hasMore ? "+" : ""} products`}</span>}
      </div>

      <div className="-mx-2 grid grid-cols-6 gap-1 lg:mx-0 lg:gap-2">
        {catalogue.isLoading
          ? Array.from({ length: HOME_COLS * 4 }).map((_, i) => <div key={i} className="aspect-[4/7] animate-pulse rounded-lg bg-secondary" />)
          : catalogue.items.map(p => <ProductThumb key={p.id} product={p} onOpen={setSelected} />)}
      </div>
      <LoadMore cat={catalogue} label="Loading more products" />

      {showNearPicker && (
        <NearLocationModal
          current={effectiveNearLocation}
          userId={homeUser?.id}
          onSelect={saveNearLocation}
          onClose={() => setShowNearPicker(false)}
        />
      )}
    </div>
    {selected && <ProductDetail product={selected} onClose={() => setSelected(null)} />}
  </>)
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── DISCOVER TAB ─────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
function DiscoverTab() {
  const [selected, setSelected] = useState<Product | null>(null)
  const { user } = useUserAuth()
  const { data: trendsData, isLoading } = useTrends("All", "smart")

  if (selected) return <ProductDetail product={selected} onClose={() => setSelected(null)} />

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-lg font-black">Discover</h1>
        <p className="text-[12px] text-muted-foreground mt-0.5">Browse listings across Dabia</p>
      </div>

      {/* Top trending products */}
      <section className="space-y-2">
        <p className="text-xs font-bold flex items-center gap-2"><TrendingUp className="h-3.5 w-3.5 text-emerald-400" />Top Trending <span className="ml-auto text-[10px] font-normal text-muted-foreground">0% ad influence</span></p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {isLoading
            ? Array.from({ length: 9 }).map((_, i) => <SkeletonCard key={i} />)
            : trendsData?.ranked.slice(0, 9).map(p => <ProductCard key={p.id} product={p} onOpen={setSelected} currentUser={user} />)
          }
        </div>
      </section>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── SPACE TAB ────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
function RealAuctionCard({ auction }: { auction: DBAuction }) {
  const { user } = useUserAuth()
  const [live, setLive] = useState(auction)
  const [bidAmount, setBidAmount] = useState("")
  const [bidding, setBidding] = useState(false)
  const [error, setError] = useState("")
  const [timeLeft, setTimeLeft] = useState("")

  useEffect(() => {
    const unsubscribe = subscribeToAuction(auction.id!, (updated) => setLive(updated))
    return unsubscribe
  }, [auction.id])

  useEffect(() => {
    const tick = () => {
      const diff = new Date(live.ends_at).getTime() - Date.now()
      if (diff <= 0) { setTimeLeft("Ended"); return }
      const h = Math.floor(diff / 3600000), m = Math.floor((diff % 3600000) / 60000), s = Math.floor((diff % 60000) / 1000)
      setTimeLeft(h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`)
    }
    tick()
    const i = setInterval(tick, 1000)
    return () => clearInterval(i)
  }, [live.ends_at])

  const isEnded = timeLeft === "Ended" || live.status !== "live"
  const minNext = live.current_bid + live.min_increment

  const handleBid = async () => {
    if (!user) { setError("Sign in to bid"); return }
    const amount = parseFloat(bidAmount)
    if (!amount || amount < minNext) { setError(`Minimum bid is ${minNext}π`); return }
    setBidding(true); setError("")
    const res = await placeBid(auction.id!, user.id!, user.username, amount)
    setBidding(false)
    if (res.ok && res.auction) { setLive(res.auction); setBidAmount("") }
    else setError(res.error || "Bid failed")
  }

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="flex h-32 items-center justify-center bg-gradient-to-br from-red-500/10 to-amber-500/5 text-5xl">{live.image || "🏆"}</div>
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-bold truncate">{live.product_name}</p>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${isEnded ? "bg-secondary text-muted-foreground" : "bg-red-500 text-white"}`}>
            {isEnded ? "ENDED" : "LIVE"}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>by {live.seller_name}</span>
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{timeLeft}</span>
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-xl font-black text-amber-400">{live.current_bid}π</span>
          <span className="text-[10px] text-muted-foreground">current bid</span>
        </div>
        {!isEnded && (
          <>
            <div className="flex gap-2">
              <input type="number" value={bidAmount} onChange={e => setBidAmount(e.target.value)} placeholder={`Min ${minNext}π`}
                className="flex-1 rounded-xl input-field px-3 py-2 text-sm" />
              <button onClick={handleBid} disabled={bidding} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
                {bidding ? <Loader2 className="h-4 w-4 animate-spin" /> : "Bid"}
              </button>
            </div>
            {error && <p className="text-[11px] text-red-400">{error}</p>}
          </>
        )}
        {isEnded && live.winner_user_id && (
          <p className="text-[11px] text-emerald-400 font-semibold">✓ Won by bidder</p>
        )}
      </div>
    </div>
  )
}

function RealGroupDealCard({ deal, onJoined }: { deal: DBGroupDeal; onJoined: () => void }) {
  const { user } = useUserAuth()
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState("")
  const pct = Math.round(((deal.original_price - deal.group_price) / deal.original_price) * 100)
  const progress = Math.min(100, Math.round((deal.members_joined / deal.members_needed) * 100))

  const handleJoin = async () => {
    if (!user) { setError("Sign in to join"); return }
    setJoining(true); setError("")
    const res = await joinGroupDeal(deal.id!, user.id!)
    setJoining(false)
    if (res.ok) onJoined()
    else setError(res.error || "Failed to join")
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-2xl">{deal.image || "📦"}</div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold truncate">{deal.product_name}</p>
          <div className="flex items-baseline gap-1.5">
            <span className="text-amber-400 font-black text-sm">{deal.group_price}π</span>
            <span className="text-[11px] text-muted-foreground line-through">{deal.original_price}π</span>
            <span className="text-[10px] font-bold text-emerald-400">-{pct}%</span>
          </div>
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between text-[11px]">
          <span className="text-muted-foreground">{deal.members_joined}/{deal.members_needed} joined</span>
          <span className={`font-bold ${deal.status === "full" ? "text-emerald-400" : "text-amber-400"}`}>{deal.status === "full" ? "Unlocked!" : "In progress"}</span>
        </div>
        <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
          <div className="h-full bg-amber-400 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>
      {deal.status === "open" && (
        <button onClick={handleJoin} disabled={joining} className="w-full rounded-xl bg-amber-400 py-2 text-[12px] font-bold text-black disabled:opacity-50">
          {joining ? "Joining…" : "Join Deal"}
        </button>
      )}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  )
}

function CreateAuctionModal({ onClose, onCreated, user }: { onClose: () => void; onCreated: () => void; user: DBUser }) {
  const [name, setName] = useState("")
  const [startPrice, setStartPrice] = useState("")
  const [increment, setIncrement] = useState("")
  const [hours, setHours] = useState("24")
  const [creating, setCreating] = useState(false)

  const submit = async () => {
    if (!name.trim() || !startPrice || !increment) return
    setCreating(true)
    const endsAt = new Date(Date.now() + parseFloat(hours) * 3600000).toISOString()
    await createAuction({
      seller_user_id: user.id!, seller_name: user.store_name || user.username,
      product_name: name.trim(), starting_price: parseFloat(startPrice),
      min_increment: parseFloat(increment), ends_at: endsAt,
    })
    setCreating(false)
    onCreated()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-bold">Start an Auction</p>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-2.5">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Item name" className="w-full rounded-xl input-field p-3 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" value={startPrice} onChange={e => setStartPrice(e.target.value)} placeholder="Starting price (π)" className="rounded-xl input-field p-3 text-sm" />
            <input type="number" value={increment} onChange={e => setIncrement(e.target.value)} placeholder="Min increment (π)" className="rounded-xl input-field p-3 text-sm" />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-muted-foreground">Duration (hours)</label>
            <input type="number" value={hours} onChange={e => setHours(e.target.value)} className="w-full rounded-xl input-field p-3 text-sm" />
          </div>
        </div>
        <button onClick={submit} disabled={creating} className="mt-3 w-full rounded-2xl bg-amber-400 py-3 text-sm font-bold text-black disabled:opacity-50">
          {creating ? "Starting…" : "Start Auction"}
        </button>
      </div>
    </div>
  )
}

function SpaceTab() {
  const { user } = useUserAuth()
  const [auctions, setAuctions] = useState<DBAuction[]>([])
  const [deals, setDeals] = useState<DBGroupDeal[]>([])
  const [announcements, setAnnouncements] = useState<DBPost[]>([])
  const [liveStreams, setLiveStreams] = useState<DBLiveStream[]>([])
  const [upcoming, setUpcoming] = useState<DBLiveStream[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateAuction, setShowCreateAuction] = useState(false)
  const [showCreateStream, setShowCreateStream] = useState(false)
  const [showCreatePost, setShowCreatePost] = useState(false)
  const [activeStream, setActiveStream] = useState<DBLiveStream | null>(null)
  const isMerchant = user && ["merchant", "company", "factory", "agent", "service_provider", "partner"].includes(user.role || "")

  const load = useCallback(() => {
    setLoading(true)
    // Auctions and group deals are paused, so they are not fetched. Their
    // tables do not exist yet and every load asked for them anyway, costing
    // two 404s per visit. See LIVE_TRADING_ENABLED.
    const auctionsP = LIVE_TRADING_ENABLED ? getLiveAuctions()   : Promise.resolve([] as DBAuction[])
    const dealsP    = LIVE_TRADING_ENABLED ? getOpenGroupDeals() : Promise.resolve([] as DBGroupDeal[])
    Promise.all([auctionsP, dealsP, getFeedPosts(100), getLiveStreams(), getUpcomingStreams()])
      .then(([a, d, posts, live, up]) => { setAuctions(a); setDeals(d); setAnnouncements(posts.filter(p => p.type === "announcement")); setLiveStreams(live); setUpcoming(up) })
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => { load() }, [load])
  // تحديث دوري للبثوث الحية (تظهر فور بدء تاجر بثاً)
  useEffect(() => { const t = setInterval(() => { getLiveStreams().then(setLiveStreams); getUpcomingStreams().then(setUpcoming) }, 20000); return () => clearInterval(t) }, [])

  if (activeStream) return <LiveStreamRoom stream={activeStream} user={user} onClose={() => { setActiveStream(null); load() }} />

  return (
    <div className="space-y-6 pb-6">
      <div>
        <h1 className="text-lg font-black">Space</h1>
        <p className="text-[12px] text-muted-foreground mt-0.5">Communities, live streams, auctions & group deals</p>
      </div>

      {/* Communities — نظام مجموعات منظّم للشركات والحسابات المهمة */}
      <Link href="/groups">
        <div className="flex items-center gap-3 rounded-2xl border border-blue-400/20 bg-gradient-to-br from-blue-400/10 to-transparent p-3.5 active:scale-[0.99] transition-transform">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/15">
            <Users2 className="h-5 w-5 text-blue-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold">Communities</p>
            <p className="text-[11px] text-muted-foreground">Join brands & companies, or start your own community</p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
        </div>
      </Link>

      {/* Live streaming — بث مباشر للتجار */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold flex items-center gap-2 flex-1">
            <Radio className="h-3.5 w-3.5 text-red-500 animate-pulse" />Live Now
          </p>
          {isMerchant && (
            <button onClick={() => setShowCreateStream(true)} className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white">
              <Video className="h-3 w-3" />Go Live
            </button>
          )}
        </div>
        {loading ? <SkeletonCard /> : liveStreams.length === 0 ? (
          <p className="text-[12px] text-muted-foreground text-center py-4">No live streams right now</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {liveStreams.map(ls => (
              <button key={ls.id} onClick={() => setActiveStream(ls)} className="rounded-2xl border border-red-500/30 bg-card overflow-hidden text-left active:scale-95 transition-transform">
                <div className="relative h-24 bg-gradient-to-br from-red-500/20 to-amber-500/10 flex items-center justify-center">
                  {ls.cover_image?.startsWith("http") ? <img src={ls.cover_image} alt="" className="h-full w-full object-cover" /> : <Radio className="h-8 w-8 text-red-500/50" />}
                  <span className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[9px] font-black text-white"><Radio className="h-2.5 w-2.5" />LIVE</span>
                  <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[9px] font-bold text-white"><Users className="h-2.5 w-2.5" />{ls.viewer_count ?? 0}</span>
                </div>
                <div className="p-2">
                  <p className="truncate text-[12px] font-bold">{ls.title}</p>
                  <p className="truncate text-[10px] text-muted-foreground">{ls.host_username}</p>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* بثوث مجدولة قادمة — إعلان مسبق */}
        {upcoming.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5"><CalendarClock className="h-3 w-3" />Upcoming</p>
            {upcoming.map(u => (
              <div key={u.id} className="flex items-center gap-2 rounded-xl border border-border bg-card p-2.5">
                <CalendarClock className="h-4 w-4 text-amber-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-bold">{u.title}</p>
                  <p className="text-[10px] text-muted-foreground">{u.host_username} · {u.scheduled_at ? new Date(u.scheduled_at).toLocaleString() : ""}</p>
                </div>
                {user && String(user.id) === String(u.host_user_id) && (
                  <button onClick={() => startStream(String(u.id)).then(r => r && setActiveStream(r))} className="rounded-lg bg-red-600 px-2.5 py-1 text-[10px] font-bold text-white shrink-0">Start now</button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Announcements + Create Post for all users */}
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold flex items-center gap-2 flex-1">
            <Megaphone className="h-3.5 w-3.5 text-blue-400" />Announcements
          </p>
          {user && (
            <button onClick={() => setShowCreatePost(true)}
              className="flex items-center gap-1 rounded-lg bg-blue-500 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95">
              <Plus className="h-3 w-3" />Post
            </button>
          )}
        </div>
        {announcements.length === 0 ? (
          <p className="text-[12px] text-muted-foreground text-center py-3">No announcements yet</p>
        ) : announcements.slice(0, 5).map(a => (
          <div key={a.id} className="rounded-xl border border-blue-400/20 bg-blue-400/5 p-3 flex items-start gap-2">
            <BadgeCheck className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-[12px] font-bold">{a.username}</p>
              <p className="text-[12px] text-muted-foreground">{a.text}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Live auctions — مزايدات حقيقية مع تحديث لحظي عبر Supabase Realtime */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold flex items-center gap-2 flex-1">
            <Radio className={`h-3.5 w-3.5 ${LIVE_TRADING_ENABLED ? "text-red-400 animate-pulse" : "text-muted-foreground"}`} />
            Live Auctions
          </p>
          {LIVE_TRADING_ENABLED && isMerchant && (
            <button onClick={() => setShowCreateAuction(true)} className="flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-black">
              <Plus className="h-3 w-3" />Start
            </button>
          )}
        </div>
        {!LIVE_TRADING_ENABLED ? (
          <PausedFeature
            icon={Gavel}
            title="Auctions are paused"
            body="Bidding is built and ready, but it stays off until settlement has been through a full security review. We would rather open it late than open it wrong."
          />
        ) : loading ? <SkeletonCard /> : auctions.length === 0 ? (
          <p className="text-[12px] text-muted-foreground text-center py-6">No live auctions right now</p>
        ) : auctions.map(a => <RealAuctionCard key={a.id} auction={a} />)}
      </section>

      {/* Group shopping — خصم حقيقي يُفعَّل فعلياً عند بلوغ العدد */}
      <section className="space-y-3">
        <p className="text-xs font-bold flex items-center gap-2">
          <Users className={`h-3.5 w-3.5 ${LIVE_TRADING_ENABLED ? "text-teal-400" : "text-muted-foreground"}`} />
          Group Deals
        </p>
        {!LIVE_TRADING_ENABLED ? (
          <PausedFeature
            icon={Users}
            title="Group deals are paused"
            body="Buying together at a lower price is built, and switches on alongside auctions once the same review is done."
          />
        ) : loading ? <SkeletonCard /> : deals.length === 0 ? (
          <p className="text-[12px] text-muted-foreground text-center py-6">No open group deals right now</p>
        ) : deals.map(d => <RealGroupDealCard key={d.id} deal={d} onJoined={load} />)}
      </section>

      {showCreateAuction && user && (
        <CreateAuctionModal onClose={() => setShowCreateAuction(false)} onCreated={load} user={user} />
      )}
      {showCreateStream && user && (
        <CreateStreamModal onClose={() => setShowCreateStream(false)} user={user}
          onGoLive={(s) => { setShowCreateStream(false); setActiveStream(s) }}
          onScheduled={() => { setShowCreateStream(false); load() }} />
      )}
      {showCreatePost && user && (
        <CreatePostModal onClose={() => setShowCreatePost(false)} onCreated={load} user={user} defaultMode="announce" />
      )}
    </div>
  )
}

// ── إنشاء بث: بدء فوري أو جدولة مع إعلان مسبق ──────────────────────────────
function CreateStreamModal({ onClose, user, onGoLive, onScheduled }:
  { onClose: () => void; user: DBUser; onGoLive: (s: DBLiveStream) => void; onScheduled: () => void }) {
  useCloseOnBack(onClose)
  const [title, setTitle] = useState("")
  const [desc, setDesc] = useState("")
  const [mode, setMode] = useState<"now" | "schedule">("now")
  const [scheduledAt, setScheduledAt] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async () => {
    if (!title.trim()) { setError("Add a title for your stream"); return }
    if (mode === "schedule" && !scheduledAt) { setError("Pick a date & time"); return }
    setBusy(true); setError("")
    const s = await createStream({
      host_user_id: user.id!, host_username: user.username, title: title.trim(),
      description: desc.trim() || null,
      status: mode === "now" ? "live" : "scheduled",
      scheduled_at: mode === "schedule" ? new Date(scheduledAt).toISOString() : null,
      started_at: mode === "now" ? new Date().toISOString() : null,
    })
    setBusy(false)
    if (!s) { setError("Could not create the stream"); return }
    // إعلان مسبق تلقائي في الفيد الاجتماعي عند الجدولة
    if (mode === "schedule") { try { await createAnnouncement(user.id!, user.username, `🔴 Going live soon: "${title.trim()}" — ${new Date(scheduledAt).toLocaleString()}`) } catch {} ; onScheduled() }
    else onGoLive(s)
  }

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8 space-y-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold flex items-center gap-2"><Video className="h-4 w-4 text-red-500" />Start a Live Stream</p>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        {error && <p className="rounded-lg bg-red-400/10 px-3 py-2 text-[12px] text-red-400">{error}</p>}
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Stream title (e.g. New arrivals 🔥)" maxLength={80}
          className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
        <textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="Description (optional)" rows={2} maxLength={200}
          className="w-full rounded-xl input-field px-3 py-2.5 text-sm resize-none" />
        <div className="flex gap-2">
          <button onClick={() => setMode("now")} className={`flex-1 rounded-xl py-2 text-[12px] font-bold ${mode === "now" ? "bg-red-600 text-white" : "border border-border text-muted-foreground"}`}>Go live now</button>
          <button onClick={() => setMode("schedule")} className={`flex-1 rounded-xl py-2 text-[12px] font-bold ${mode === "schedule" ? "bg-amber-400 text-black" : "border border-border text-muted-foreground"}`}>Schedule</button>
        </div>
        {mode === "schedule" && (
          <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)}
            className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
        )}
        <button onClick={submit} disabled={busy}
          className="w-full rounded-xl bg-amber-400 py-3 text-sm font-bold text-black active:scale-[0.99] disabled:opacity-50">
          {busy ? "Please wait…" : mode === "now" ? "Go Live Now" : "Schedule & Announce"}
        </button>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── BUSINESS TAB ─────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
function BusinessTab() {
  const { user: bizUser }           = useUserAuth()
  const realStats = useRealStats()
  const { data: subData }           = useSubscription(bizUser?.id || "")
  const [section, setSection]       = useState<"dashboard" | "brands" | "plans">("dashboard")
  const [activating, setActivating] = useState(false)
  const [planMsg, setPlanMsg]       = useState("")
  const [showAnnounce, setShowAnnounce] = useState(false)
  const [announceText, setAnnounceText] = useState("")
  const [announcing, setAnnouncing]     = useState(false)
  const [announceMsg, setAnnounceMsg]   = useState("")

  const [myAnnouncements, setMyAnnouncements] = useState<DBPost[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editVal, setEditVal] = useState("")

  const loadAnnouncements = useCallback(() => {
    if (!bizUser?.id) return
    getPostsByUser(bizUser.id).then(ps => setMyAnnouncements(ps.filter(p => p.type === "announcement")))
  }, [bizUser?.id])
  useEffect(() => { loadAnnouncements() }, [loadAnnouncements])

  const sendAnnouncement = async () => {
    if (!bizUser?.id || !announceText.trim()) return
    setAnnouncing(true)
    const post = await createAnnouncement(bizUser.id, bizUser.store_name || bizUser.username, announceText.trim(), true)
    setAnnouncing(false)
    if (post) { setAnnounceMsg("✓ Sent to Space feed"); setAnnounceText(""); loadAnnouncements(); setTimeout(() => { setAnnounceMsg(""); setShowAnnounce(false) }, 1500) }
    else setAnnounceMsg("Failed to send")
  }

  const saveAnnouncementEdit = async (id: string) => {
    if (!editVal.trim()) return
    await updatePost(id, editVal.trim())
    setEditingId(null); loadAnnouncements()
  }
  const removeAnnouncement = async (id: string) => {
    if (!confirm("Delete this announcement?")) return
    await deletePost(id); loadAnnouncements()
  }

  const sub = subData?.subscription

  const plans = [
    {
      tier: "pro" as const, label: "Premium Seller", price: 49,
      color: "border-amber-400/30 bg-amber-400/5",
      icon: <Crown className="h-5 w-5 text-amber-400" />,
      // مزايا فعلية تعمل تقنياً بعد التفعيل (لا واجهة فقط):
      features: [
        "Verified Premium badge on every product & post",
        "Priority placement in the smart feed & search",
        "Premium storefront styling (gold highlight)",
        "Business analytics dashboard",
      ],
    },
    {
      tier: "enterprise" as const, label: "Official Brand", price: 199,
      color: "border-blue-400/30 bg-blue-400/5",
      icon: <Building className="h-5 w-5 text-blue-400" />,
      features: [
        "Official Brand badge (blue, verified) on all listings",
        "Top priority placement across discovery & search",
        "Distinct official storefront styling",
        "Includes every Premium perk",
      ],
    },
  ]

  const PLAN_PRICES: Record<"pro" | "enterprise", number> = { pro: 49, enterprise: 199 }

  const activatePlan = useCallback(async (tier: "pro" | "enterprise") => {
    if (!bizUser?.id) { setPlanMsg("Please log in to activate a plan"); return }
    const hasPi = typeof window !== "undefined" && !!window.Pi
    if (!hasPi) { setPlanMsg("Pi payment requires Pi Browser — open this app inside Pi Browser to subscribe"); return }

    setActivating(true); setPlanMsg("")

    // Pre-authenticate with Pi to get an access token for Pi-only users
    // who have no Supabase session — the token is verified server-side.
    let piAccessToken: string | null = null
    try {
      const piAuth = await window.Pi!.authenticate(["payments", "username"], () => {})
      piAccessToken = piAuth?.accessToken ?? null
      try { setPiAccessToken(piAccessToken) } catch {}
    } catch {}

    const buildPaymentHeaders = async (): Promise<Record<string, string>> => {
      const headers: Record<string, string> = { "Content-Type": "application/json" }
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`
      else if (piAccessToken) headers["X-Pi-Token"] = piAccessToken
      return headers
    }

    try {
      window.Pi!.createPayment(
        {
          amount: PLAN_PRICES[tier],
          memo: `Dabia ${tier} subscription`,
          metadata: { tier, userId: bizUser.id },
        },
        {
          onReadyForServerApproval: async (paymentId: string) => {
            try {
              await fetch("/api/dabia/payments", {
                method: "POST",
                headers: await buildPaymentHeaders(),
                body: JSON.stringify({ action: "approve", paymentId }),
              })
            } catch {}
          },
          onReadyForServerCompletion: async (paymentId: string, txid: string) => {
            try {
              await fetch("/api/dabia/payments", {
                method: "POST",
                headers: await buildPaymentHeaders(),
                body: JSON.stringify({ action: "complete", paymentId, txid }),
              })
            } catch {}
            const res = await fetch("/api/dabia/subscriptions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId: bizUser.id, tier, paymentId, txId: txid }),
            })
            const data = await res.json()
            setPlanMsg(data.success ? `${tier.toUpperCase()} activated!` : (data.error || "Activation failed"))
            mutate(`/api/dabia/subscriptions?userId=${bizUser.id}`)
            setActivating(false)
          },
          onCancel: () => { setActivating(false); setPlanMsg("Payment cancelled") },
          onError:  (err: any) => { setActivating(false); setPlanMsg(err?.message || "Payment failed") },
        }
      )
    } catch (e) {
      setActivating(false)
      setPlanMsg(e instanceof Error ? e.message : "Payment failed")
    }
  }, [bizUser?.id])

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black">Business</h1>
          <p className="text-[12px] text-muted-foreground mt-0.5">Analytics, brands and plans</p>
        </div>
        {sub && (
          <span className="flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-400">
            <Crown className="h-3.5 w-3.5" />{sub.tier.toUpperCase()}
          </span>
        )}
      </div>

      {/* Section nav */}
      <div className="flex gap-1.5">
        {(["dashboard", "brands", "plans"] as const).map(sec => (
          <button key={sec} onClick={() => setSection(sec)}
            className={`flex-1 rounded-xl py-2 text-[12px] font-bold capitalize transition-all ${section === sec ? "btn-primary text-black" : "border border-border bg-secondary/40 text-muted-foreground"}`}>
            {sec}
          </button>
        ))}
      </div>

      {bizUser && bizUser.role !== "buyer" && bizUser.status === "active" && (
        <button onClick={() => setShowAnnounce(true)} className="w-full flex items-center justify-center gap-2 rounded-2xl border border-blue-400/30 bg-blue-400/10 py-3 text-[13px] font-bold text-blue-400">
          <Megaphone className="h-4 w-4" />Send Announcement to Space
        </button>
      )}

      {/* إدارة إعلاناتك — تعديل/حذف فعلي (كان ناقصاً في صفحة برو) */}
      {bizUser && bizUser.role !== "buyer" && myAnnouncements.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5"><Megaphone className="h-3 w-3" />Your Announcements</p>
          {myAnnouncements.map(a => (
            <div key={a.id} className="rounded-xl border border-border bg-card p-3 space-y-2">
              {editingId === String(a.id) ? (
                <>
                  <textarea value={editVal} onChange={e => setEditVal(e.target.value)} rows={3}
                    className="w-full rounded-lg input-field p-2 text-[12px] resize-none" />
                  <div className="flex gap-2">
                    <button onClick={() => saveAnnouncementEdit(String(a.id))} className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-black">Save</button>
                    <button onClick={() => setEditingId(null)} className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">Cancel</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[12px] text-foreground/90 whitespace-pre-wrap">{a.text}</p>
                  <div className="flex items-center gap-3">
                    <button onClick={() => { setEditingId(String(a.id)); setEditVal(a.text || "") }} className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"><Edit3 className="h-3 w-3" />Edit</button>
                    <button onClick={() => removeAnnouncement(String(a.id))} className="flex items-center gap-1 text-[11px] font-semibold text-red-400"><Trash2 className="h-3 w-3" />Delete</button>
                    {a.created_at && <span className="ml-auto text-[10px] text-muted-foreground">{new Date(a.created_at).toLocaleDateString()}</span>}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {showAnnounce && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowAnnounce(false)}>
          <div className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-4 pb-8" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-bold">Official Announcement</p>
              <button onClick={() => setShowAnnounce(false)}><X className="h-4 w-4" /></button>
            </div>
            <textarea value={announceText} onChange={e => setAnnounceText(e.target.value)} rows={4}
              placeholder="New product launch, sale, or update..."
              className="w-full rounded-xl input-field p-3 text-sm" />
            {announceMsg && <p className="mt-2 text-[12px] text-amber-400">{announceMsg}</p>}
            <button onClick={sendAnnouncement} disabled={announcing} className="mt-3 w-full rounded-2xl bg-amber-400 py-3 text-sm font-bold text-black disabled:opacity-50">
              {announcing ? "Sending…" : "Send to Everyone"}
            </button>
          </div>
        </div>
      )}

      {/* DASHBOARD — إحصائيات حقيقية مبنية فعلياً على Supabase */}
      {section === "dashboard" && (
        <div className="space-y-3">
          {realStats ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Total Orders",      val: fmtNum(realStats.totalOrders),     icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />, border: "border-emerald-400/20" },
                  { label: "Total Volume",      val: `${fmtNum(realStats.totalVolumePi)}π`, icon: <Wallet className="h-4 w-4 text-amber-400" />,      border: "border-amber-400/20"   },
                  { label: "Registered Users",  val: fmtNum(realStats.totalUsers),      icon: <Users className="h-4 w-4 text-blue-400" />,          border: "border-blue-400/20"    },
                  { label: "Listed Products",   val: fmtNum(realStats.totalProducts),   icon: <BadgeCheck className="h-4 w-4 text-emerald-400" />,  border: "border-emerald-400/20" },
                ].map(m => (
                  <div key={m.label} className={`rounded-2xl border ${m.border} bg-card p-3`}>
                    <div className="flex items-center gap-2 mb-1.5">{m.icon}<span className="text-[10px] text-muted-foreground">{m.label}</span></div>
                    <p className="text-xl font-black">{m.val}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary">
                  <Store className="h-4 w-4 text-amber-400" />
                </div>
                <div>
                  <p className="text-[12px] font-bold">{fmtNum(realStats.activeMerchants)} Active Merchant Accounts</p>
                  <p className="text-[11px] text-muted-foreground">Verified and currently selling on Dabia</p>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-3 flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary">
                  <Zap className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-[12px] font-bold">Fair Ranking Guaranteed</p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground mt-0.5">Sponsored listings are always clearly labeled and kept visually separate from organic results.</p>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 rounded-2xl skeleton-shimmer" />)}</div>
          )}
        </div>
      )}

      {/* BRANDS */}
      {section === "brands" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-blue-400/20 bg-blue-400/5 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/20">
                <Building className="h-5 w-5 text-blue-400" />
              </div>
              <div>
                <p className="font-bold text-sm text-blue-400">Official Brand Accounts</p>
                <p className="text-[11px] text-muted-foreground">Manufacturer-verified storefronts</p>
              </div>
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              Official Brand accounts are exclusively for verified manufacturers and companies, reviewed manually before approval. Products from Official accounts are clearly labeled so buyers always know the source.
            </p>
            <div className="space-y-1.5">
              {[
                { label: "Dedicated verified storefront",      icon: <Store className="h-3.5 w-3.5 text-blue-400" /> },
                { label: "Manually verified Official badge",  icon: <ShieldCheck className="h-3.5 w-3.5 text-blue-400" /> },
                { label: "Direct manufacturer pricing",         icon: <Tag className="h-3.5 w-3.5 text-blue-400" /> },
                { label: "Separated from imitation listings",   icon: <BadgeCheck className="h-3.5 w-3.5 text-blue-400" /> },
              ].map(f => (
                <div key={f.label} className="flex items-center gap-2.5 rounded-xl bg-background/60 px-3 py-2">
                  {f.icon}<span className="text-[11px] font-medium">{f.label}</span>
                </div>
              ))}
            </div>
            <button onClick={() => setSection("plans")} className="w-full rounded-xl border border-blue-400/30 bg-blue-400/10 py-2.5 text-[12px] font-bold text-blue-400 hover:bg-blue-400/15 transition-colors">
              Apply for Official Brand Status
            </button>
          </div>

          <div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/20">
                <Crown className="h-5 w-5 text-amber-400" />
              </div>
              <div>
                <p className="font-bold text-sm text-amber-400">Premium Sellers</p>
                <p className="text-[11px] text-muted-foreground">Verified high-trust merchants</p>
              </div>
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground">Premium sellers are thoroughly verified with high trust scores. They display the gold badge and receive priority in price comparison results.</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[{ label: "Trust Score", val: "95+" }, { label: "Sales", val: "500+" }, { label: "Reviews", val: "100+" }].map(m => (
                <div key={m.label} className="rounded-xl bg-background/60 p-2">
                  <p className="font-black text-base text-amber-400">{m.val}</p>
                  <p className="text-[10px] text-muted-foreground">{m.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PLANS */}
      {section === "plans" && (
        <div className="space-y-3">
          {sub && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3 flex items-center gap-3">
              <Crown className="h-6 w-6 text-amber-400 shrink-0" />
              <div>
                <p className="text-sm font-bold capitalize">{sub.tier} Plan Active</p>
                <p className="text-[10px] text-muted-foreground">Expires {sub.expiresAt.slice(0, 10)}</p>
              </div>
            </div>
          )}
          {plans.map(p => (
            <div key={p.tier} className={`rounded-2xl border p-4 space-y-3 ${p.color}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">{p.icon}<p className="font-bold">{p.label}</p></div>
                <p className="text-xl font-black text-amber-400">{fmtPi(p.price)}<span className="text-[11px] font-normal text-muted-foreground">/mo</span></p>
              </div>
              <ul className="space-y-1.5">
                {p.features.map(f => (
                  <li key={f} className="flex items-start gap-2 text-[11px]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
                    <span className="text-muted-foreground leading-tight">{f}</span>
                  </li>
                ))}
              </ul>
              <button onClick={() => activatePlan(p.tier)} disabled={activating || sub?.tier === p.tier}
                className={`w-full rounded-xl py-2.5 text-sm font-bold transition-all disabled:opacity-50 ${sub?.tier === p.tier ? "bg-emerald-400/10 text-emerald-400" : "btn-primary text-black"}`}>
                {sub?.tier === p.tier ? "Active Plan" : activating ? "Activating…" : `Activate ${p.label}`}
              </button>
            </div>
          ))}
          {planMsg && <p className="text-center text-[11px] text-emerald-400">{planMsg}</p>}
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── PROFILE TAB ──────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
function ProfileTab() {
  const { user: profileUser, loading: profileLoading, updateProfile } = useUserAuth()
  // Decides which sign-in path the guest card offers: email on the public
  // web, Pi-only on the Pi surface. See lib/pi-mode.ts.
  const piMode = usePiMode()
  const { data: subData } = useSubscription(profileUser?.id || "")
  const sub = subData?.subscription
  const [orderCount, setOrderCount] = useState<number | null>(null)
  const [savedCountReal, setSavedCountReal] = useState<number | null>(null)
  const [shareMsg, setShareMsg] = useState("")
  const [hideBalancePreview, setHideBalancePreview] = useState(false)
  // الرصيد يُجلب من مسار خادم موثّق (عمود wallet_balance لم يعد مقروءاً من العميل)
  const [walletPreview, setWalletPreview] = useState<number>(0)
  const [followCounts, setFollowCounts] = useState<{ followers: number; following: number }>({ followers: 0, following: 0 })
  const [connTab, setConnTab] = useState<"followers" | "following" | null>(null)
  const [togglingLoc, setTogglingLoc] = useState(false)
  const [analyticsData, setAnalyticsData] = useState<{ summary?: any; byCountry?: any[] } | null>(null)
  useEffect(() => {
    try { setHideBalancePreview(localStorage.getItem("dabia_hide_balance") === "true") } catch {}
    // ميزة ألوان السمة أُزيلت؛ نمحو اختياراً قديماً بقي على الجهاز.
    try { localStorage.removeItem("dabia_colortheme") } catch {}
  }, [])

  const toggleHideLocation = useCallback(async () => {
    if (!profileUser?.id || togglingLoc) return
    setTogglingLoc(true)
    const next = !profileUser.hide_location
    try {
      const ok = await setHideLocation(profileUser.id, next, profileUser.pi_uid)
      if (ok) {
        await updateProfile({ hide_location: next })
      } else {
        alert(next ? "Could not hide location — please try again." : "Could not show location — please try again.")
      }
    } catch {
      alert("Could not update location setting.")
    } finally {
      setTogglingLoc(false)
    }
  }, [profileUser, togglingLoc, updateProfile])

  useEffect(() => {
    if (!profileUser?.id) return
    getOrdersByBuyer(profileUser.id).then(orders => setOrderCount(orders.length)).catch(() => setOrderCount(0))
    getSavedProducts(profileUser.id).then(list => setSavedCountReal(list.length)).catch(() => setSavedCountReal(0))
    getFollowCounts(profileUser.id).then(setFollowCounts).catch(() => {})
    getWalletBalance(profileUser.id).then(setWalletPreview).catch(() => setWalletPreview(0))
    // جلب تحليلات الزوار للأدمين فقط
    if (profileUser.emall === "maskmal088@gmail.com") {
      supabase.auth.getSession().then(({ data }) => {
        const token = data.session?.access_token
        if (!token) return
        fetch("/api/dabia/analytics", {
          headers: { Authorization: `Bearer ${token}` },
        }).then(r => r.ok ? r.json() : null).then(d => { if (d) setAnalyticsData(d) }).catch(() => {})
      })
    }
  }, [profileUser?.id, profileUser?.emall])

  const handleShareApp = useCallback(async () => {
    const url = (typeof window !== "undefined" && window.location?.origin) || "https://dabia4490.pinet.com"
    const text = "Join me on Dabia — smart social commerce on Pi Network! 🚀"
    try {
      if (navigator.share) {
        await navigator.share({ title: "Dabia", text, url })
      } else {
        await navigator.clipboard?.writeText(`${text} ${url}`)
        setShareMsg("✓ Link copied to clipboard")
        setTimeout(() => setShareMsg(""), 2500)
      }
    } catch {
      // المستخدم أغلق نافذة المشاركة — لا حاجة لرسالة خطأ
    }
  }, [])

  // أثناء تحميل بيانات المستخدم — لا نعرض شيئاً يعتمد عليها لمنع الانهيار
  if (profileLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20">
        <div className="h-10 w-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
        <p className="text-[12px] text-muted-foreground">Loading profile…</p>
      </div>
    )
  }

  const isMerchant = !!profileUser && profileUser.role !== "buyer"
  const isPending  = !!profileUser && profileUser.status === "pending"
  const savedCount = savedCountReal ?? 0

  const actions = [
    { label: "Order History",  icon: <Receipt className="h-4 w-4" />,     badge: orderCount === null ? "…" : `${orderCount} order${orderCount === 1 ? "" : "s"}`,  href: "/orders", onAction: null },
    { label: "Saved Products", icon: <BookmarkPlus className="h-4 w-4" />, badge: savedCountReal === null ? "…" : `${savedCount} item${savedCount === 1 ? "" : "s"}`,     href: "/saved", onAction: null },
    { label: "Invite & Earn",  icon: <UserPlus className="h-4 w-4" />,     badge: "Share App", href: null, onAction: handleShareApp },
    { label: profileUser?.hide_location ? "Show My Location" : "Hide My Location", icon: profileUser?.hide_location ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />, badge: profileUser?.hide_location ? "Hidden" : "Visible", href: null, onAction: toggleHideLocation },
    { label: "Security",       icon: <ShieldCheck className="h-4 w-4" />,  badge: "",             href: "/security", onAction: null },
    ...(isPending ? [
      { label: "Account Verification", icon: <Clock className="h-4 w-4" />, badge: "⏳ Pending", href: "/account" },
    ] : []),
    ...(isMerchant ? [
      { label: "Add Product",   icon: <Store className="h-4 w-4" />,        badge: "Merchant",     href: "/products/add" },
      { label: "My Products",   icon: <Layers className="h-4 w-4" />,       badge: "",             href: "/products/my" },
    ] : [
      { label: "Start Selling", icon: <Store className="h-4 w-4" />,        badge: "Free",         href: "/products/add" },
    ]),
    ...(profileUser?.emall === "maskmal088@gmail.com" ? [
      { label: "Admin Verification Panel", icon: <ShieldCheck className="h-4 w-4" />, badge: "Admin", href: "/admin" },
    ] : []),
    { label: "Social Links",  icon: <Share2 className="h-4 w-4" />,       badge: "",             href: "/social-links", onAction: null },
    { label: "Settings",       icon: <Activity className="h-4 w-4" />,     badge: "",             href: "/settings" },
  ]

  return (
    <div className="space-y-3 pb-6">

      {/* ── BENTO HERO ───────────────────────────────────────────────────────── */}
      {profileUser ? (
        <>
          {/* Hero card */}
          <div className="relative rounded-3xl overflow-hidden border border-amber-400/20 bg-gradient-to-br from-amber-400/8 via-background to-background">
            {/* Subtle accent glow */}
            <div className="absolute -top-8 -right-8 h-32 w-32 rounded-full bg-amber-400/8 blur-2xl pointer-events-none" />

            <div className="relative p-4 flex items-start gap-3">
              {/* Avatar */}
              <div className="relative shrink-0">
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-3xl font-black text-black overflow-hidden select-none">
                  {profileUser.avatar_url
                    ? <img src={profileUser.avatar_url} alt="" className="h-full w-full object-cover" />
                    : (profileUser.username || "U")[0].toUpperCase()
                  }
                </div>
                <span className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-background ${profileUser.status === "pending" ? "bg-amber-400" : "bg-emerald-400"}`}>
                  {profileUser.status === "pending"
                    ? <Clock className="h-2.5 w-2.5 text-black" />
                    : <CheckCircle2 className="h-2.5 w-2.5 text-black" />
                  }
                </span>
              </div>

              {/* Identity */}
              <div className="flex-1 min-w-0 pt-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-lg font-black leading-none truncate">{profileUser.username}</p>
                  {sub && (
                    <span className="flex items-center gap-0.5 rounded-full bg-amber-400/15 border border-amber-400/25 px-1.5 py-0.5 text-[9px] font-bold text-amber-400">
                      <Crown className="h-2 w-2" />{sub.tier.toUpperCase()}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground capitalize mt-0.5">{profileUser.role?.replace("_", " ")} · {profileUser.status === "pending" ? "Under Review" : "Active"}</p>
                {profileUser.bio && (
                  <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed line-clamp-2">{profileUser.bio}</p>
                )}
                {profileUser.website_url && /^https?:\/\//i.test(profileUser.website_url) && (
                  <a href={profileUser.website_url} target="_blank" rel="noopener noreferrer"
                    className="mt-1 flex items-center gap-1 text-[10px] text-amber-400 truncate">
                    <Globe2 className="h-2.5 w-2.5 shrink-0" />{profileUser.website_url}
                  </a>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-1.5 shrink-0">
                <Link href="/edit-profile">
                  <button className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 active:scale-95" title="Edit">
                    <Edit3 className="h-3.5 w-3.5 text-amber-400" />
                  </button>
                </Link>
                <button onClick={async () => {
                  const origin = (typeof window !== "undefined" && window.location?.origin) || "https://dabia4490.pinet.com"
                  const url = `${origin}/u/${profileUser.id}`
                  const text = `Check out ${profileUser.username} on Dabia${profileUser.store_name ? ` — ${profileUser.store_name}` : ""}`
                  try {
                    if (navigator.share) { await navigator.share({ title: profileUser.username, text, url }) }
                    else { await navigator.clipboard?.writeText(`${text} ${url}`); setShareMsg("✓ Copied"); setTimeout(() => setShareMsg(""), 2500) }
                  } catch {}
                }} className="flex h-8 w-8 items-center justify-center rounded-xl border border-border active:scale-95" title="Share">
                  <Share2 className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </div>
            </div>

            {/* Social links row */}
            <div className="px-4 pb-3 flex items-center gap-2">
              {profileUser.social_links?.telegram?.enabled && profileUser.social_links.telegram.url && /^https?:\/\//i.test(profileUser.social_links.telegram.url) && (
                <a href={profileUser.social_links.telegram.url} target="_blank" rel="noopener noreferrer" className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary border border-border"><Send className="h-3 w-3" /></a>
              )}
              {profileUser.social_links?.instagram?.enabled && profileUser.social_links.instagram.url && /^https?:\/\//i.test(profileUser.social_links.instagram.url) && (
                <a href={profileUser.social_links.instagram.url} target="_blank" rel="noopener noreferrer" className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary border border-border"><Instagram className="h-3 w-3" /></a>
              )}
              {profileUser.social_links?.x?.enabled && profileUser.social_links.x.url && /^https?:\/\//i.test(profileUser.social_links.x.url) && (
                <a href={profileUser.social_links.x.url} target="_blank" rel="noopener noreferrer" className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary border border-border"><Twitter className="h-3 w-3" /></a>
              )}
              <Link href="/social-links" className="ml-auto text-[10px] text-amber-400 font-semibold">
                {(profileUser.social_links?.telegram?.enabled || profileUser.social_links?.instagram?.enabled || profileUser.social_links?.x?.enabled) ? "Manage" : "+ Add links"}
              </Link>
            </div>
          </div>

          {/* ── BENTO STATS GRID ─────────────────────────────────────────────── */}
          <div className="grid grid-cols-4 gap-2">
            <button onClick={() => setConnTab("followers")}
              className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-3 px-2 active:scale-95 transition-transform">
              <span className="text-lg font-black leading-none">{followCounts.followers}</span>
              <span className="text-[9px] text-muted-foreground mt-0.5">Followers</span>
            </button>
            <button onClick={() => setConnTab("following")}
              className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-3 px-2 active:scale-95 transition-transform">
              <span className="text-lg font-black leading-none">{followCounts.following}</span>
              <span className="text-[9px] text-muted-foreground mt-0.5">Following</span>
            </button>
            <Link href="/orders" className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-3 px-2 active:scale-95 transition-transform">
              <span className="text-lg font-black leading-none">{orderCount === null ? "…" : orderCount}</span>
              <span className="text-[9px] text-muted-foreground mt-0.5">Orders</span>
            </Link>
            <Link href="/saved" className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-3 px-2 active:scale-95 transition-transform">
              <span className="text-lg font-black leading-none">{savedCountReal === null ? "…" : savedCount}</span>
              <span className="text-[9px] text-muted-foreground mt-0.5">Saved</span>
            </Link>
          </div>

          {/* ── WALLET BENTO ─────────────────────────────────────────────────── */}
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <Wallet className="h-3.5 w-3.5 text-amber-400" />Balance
              </p>
              <button onClick={() => setHideBalancePreview(v => { try { localStorage.setItem("dabia_hide_balance", String(!v)) } catch {} return !v })}
                className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground active:scale-95">
                {hideBalancePreview ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {hideBalancePreview ? "Show" : "Hide"}
              </button>
            </div>
            <Link href="/wallet" className="block active:scale-[0.98] transition-transform">
              <p className="text-3xl font-black text-amber-400 tracking-tight">
                {hideBalancePreview ? "•••π" : `${walletPreview.toLocaleString()}π`}
              </p>
              <Progress value={96} className="h-1 mt-2.5 mb-1" />
              <p className="text-[10px] text-muted-foreground">96% profile strength · <span className="text-amber-400 font-semibold">View wallet →</span></p>
            </Link>
          </div>

          {/* ── PLAN CARD (if subscribed) ─────────────────────────────────────── */}
          {sub && (
            <div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15">
                <Crown className="h-5 w-5 text-amber-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-black capitalize">{sub.tier} Plan</p>
                <p className="text-[10px] text-muted-foreground">Expires {sub.expiresAt.slice(0, 10)} · {sub.features.length} features</p>
              </div>
              <ChevronRight className="h-4 w-4 text-amber-400 shrink-0" />
            </div>
          )}

          {/* ── ADMIN ANALYTICS ───────────────────────────────────────────────── */}
          {profileUser?.emall === "maskmal088@gmail.com" && analyticsData && (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-4 pt-3.5 pb-2 flex items-center gap-2 border-b border-border">
                <BarChart3 className="h-4 w-4 text-amber-400 shrink-0" />
                <p className="text-[12px] font-bold flex-1">Visitor Analytics</p>
                <span className="text-[9px] text-muted-foreground">Last 30 days</span>
              </div>
              {/* Summary numbers */}
              <div className="grid grid-cols-3 gap-px bg-border">
                {[
                  { label: "Total Views", val: analyticsData.summary?.total_views ?? 0 },
                  { label: "Sessions",    val: analyticsData.summary?.unique_sessions ?? 0 },
                  { label: "Today",       val: analyticsData.summary?.views_24h ?? 0 },
                ].map(s => (
                  <div key={s.label} className="flex flex-col items-center py-3 bg-card">
                    <span className="text-lg font-black leading-none">{Number(s.val).toLocaleString()}</span>
                    <span className="text-[9px] text-muted-foreground mt-0.5">{s.label}</span>
                  </div>
                ))}
              </div>
              {/* Top countries */}
              {(analyticsData.byCountry ?? []).slice(0, 5).length > 0 && (
                <div className="px-4 py-3 space-y-1.5">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Top Countries</p>
                  {(analyticsData.byCountry as any[]).slice(0, 5).map((c: any) => (
                    <div key={c.country_code} className="flex items-center gap-2">
                      <span className="text-[11px] w-5 text-center">{getCountryFlag(c.country_code)}</span>
                      <span className="text-[11px] flex-1 truncate">{c.country_name}</span>
                      <span className="text-[11px] font-bold tabular-nums">{Number(c.views).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── QUICK ACTIONS BENTO ──────────────────────────────────────────── */}
          {shareMsg && (
            <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-400 text-center">{shareMsg}</div>
          )}
          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            {actions.map((item, i) => (
              item.href ? (
                <Link key={item.label} href={item.href}>
                  <button className={`flex w-full items-center gap-3 px-4 py-3.5 hover:bg-secondary/40 transition-colors ${i < actions.length - 1 ? "border-b border-border" : ""}`}>
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-secondary text-muted-foreground shrink-0">{item.icon}</div>
                    <span className="flex-1 text-sm font-medium text-left">{item.label}</span>
                    {item.badge && <span className="text-[11px] text-muted-foreground">{item.badge}</span>}
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </button>
                </Link>
              ) : (
                <button key={item.label} onClick={(item as any).onAction ?? undefined}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 hover:bg-secondary/40 transition-colors ${i < actions.length - 1 ? "border-b border-border" : ""}`}>
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-secondary text-muted-foreground shrink-0">{item.icon}</div>
                  <span className="flex-1 text-sm font-medium text-left">{item.label}</span>
                  {item.badge && <span className="text-[11px] text-muted-foreground">{item.badge}</span>}
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </button>
              )
            ))}
          </div>
        </>
      ) : (
        /* ── GUEST STATE ──────────────────────────────────────────────────────── */
        <div className="rounded-2xl border border-dashed border-border bg-card p-5 flex flex-col items-center gap-4 text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-secondary text-3xl font-black text-muted-foreground select-none">?</div>
          <div>
            <p className="font-black text-base">You're browsing as a guest</p>
            <p className="text-[12px] text-muted-foreground mt-1">Sign in to unlock orders, saved items, and your wallet</p>
          </div>
          {/* Both routes authenticate through Pi and nothing else now, so
              there is no longer a surface to branch on — the same two buttons
              are correct everywhere. */}
          <div className="flex w-full gap-2">
            <Link href="/login" className="flex-1">
              <button className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-[12px] font-bold active:scale-95">
                <LogIn className="h-3.5 w-3.5" />Sign In
              </button>
            </Link>
            <Link href="/register" className="flex-1">
              <button className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 py-2.5 text-[12px] font-bold text-amber-400 active:scale-95">
                <UserPlus className="h-3.5 w-3.5" />Create Account
              </button>
            </Link>
          </div>
        </div>
      )}

      {profileUser && connTab && <ConnectionsModal userId={profileUser.id!} viewerId={profileUser.id} initialTab={connTab} onClose={() => setConnTab(null)} />}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── ROOT ─────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
export default function DabiaApp() {
  const { user: dbUser, loading: userLoading, loginWithPi } = useUserAuth()
  const { piUser } = usePiNetworkAuthentication()

  // تسجيل دخول تلقائي بمعرف Pi Network عند فتح التطبيق من Pi Browser
  useEffect(() => {
    if (!piUser || dbUser || userLoading) return
    loginWithPi().catch(() => {})
  }, [piUser, dbUser, userLoading])
  const { lang, setLang, translating } = useTranslation()
  // يُقرأ التبويب المحفوظ بعد أوّل رسم لا أثناءه: قراءته داخل useState كانت
  // تجعل أوّل رسم في المتصفّح يخالف صفحة الخادم، فيرمي React خطأ hydration.
  const [tab, setTabState] = useState<Tab>("home")
  useEffect(() => {
    try { const t = sessionStorage.getItem("dabia_active_tab") as Tab | null; if (t) setTabState(t) } catch {}
  }, [])
  const setTab = useCallback((t: Tab) => {
    setTabState(t)
    try { sessionStorage.setItem("dabia_active_tab", t) } catch {}
  }, [])
  const [showNotifs, setShowNotifs] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [showLang,   setShowLang]   = useState(false)
  const [isDarkMode, setIsDarkMode] = useState(true)
  // Overflow menu for the set-once header controls (theme, language, location,
  // reels). Nothing is removed — the header just stops competing with itself.
  const [showMore,   setShowMore]   = useState(false)

  // ضمان إضافي (بجانب سكربت layout.tsx) — يُعيد فرض الثيم المحفوظ في كل مرة يُفتح التطبيق فعلياً
  //
  // This is the third place that reads dabia_theme, after layout.tsx and the
  // settings screen, and all three carry their own default. When the default
  // moved to light the other two were changed and this one was not, so the
  // pre-paint script set light and this effect immediately put dark back —
  // the flip looked like it had simply not worked. Keep the fallback here
  // identical to the other two.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("dabia_theme") || "light"
      const isDark = saved === "dark" || (saved === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
      document.documentElement.classList.toggle("dark", isDark)
      setIsDarkMode(isDark)
    } catch {}
  }, [])

  const toggleTheme = useCallback(() => {
    setIsDarkMode(prev => {
      const next = !prev
      try {
        localStorage.setItem("dabia_theme", next ? "dark" : "light")
        document.documentElement.classList.toggle("dark", next)
      } catch {}
      return next
    })
  }, [])

  // تسجيل Service Worker (Offline + Push) مرة واحدة عند التحميل
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(async reg => {
      // اطلب إذن Push إذا كان المستخدم مسجّلاً ولم يسبق الاشتراك
      if (!dbUser?.id) return
      if (Notification.permission === "denied") return
      if (Notification.permission === "default") {
        const perm = await Notification.requestPermission()
        if (perm !== "granted") return
      }
      try {
        const res = await fetch("/api/dabia/push")
        const { publicKey } = await res.json()
        if (!publicKey) return
        const existing = await reg.pushManager.getSubscription()
        const sub = existing ?? await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        })
        const { data: { session } } = await supabase.auth.getSession()
        const token = session?.access_token
        if (!token) return
        await fetch("/api/dabia/push", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            endpoint: sub.endpoint,
            p256dh:   arrayBufferToBase64(sub.getKey("p256dh")),
            auth:     arrayBufferToBase64(sub.getKey("auth")),
          }),
        })
      } catch {}
    }).catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbUser?.id])

  const { data: alertsData, mutate: refreshNotifs } = useAlerts(dbUser?.id)
  const notifs   = alertsData?.notifications ?? []

  // شارة إشعارات غير مقروءة — Realtime بدلاً من polling
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    if (!dbUser?.id) { setUnread(0); return }
    getNotificationsUnread(dbUser.id!).then(setUnread)
    const channel = supabase
      .channel(`notifs-${dbUser.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${dbUser.id}`,
      }, () => { setUnread(c => c + 1); refreshNotifs() })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [dbUser?.id, refreshNotifs])
  // فتح لوحة الإشعارات → تعليم الكل كمقروء
  const openNotifs = useCallback(() => {
    setShowNotifs(true)
    if (dbUser?.id) { markNotificationsRead(dbUser.id).then(() => { setUnread(0); refreshNotifs() }) }
  }, [dbUser?.id, refreshNotifs])

  // شارة رسائل غير مقروءة — polling بفترة أطول (30 ثانية)
  const [dmUnread, setDmUnread] = useState(0)
  useEffect(() => {
    if (!dbUser?.id) { setDmUnread(0); return }
    const load = () => getDMUnreadCount(dbUser.id!).then(setDmUnread)
    load(); const t = setInterval(load, 30000); return () => clearInterval(t)
  }, [dbUser?.id])

  // طلب إذن GPS مرة واحدة عند أول دخول للمستخدم المسجّل (الحوار الأصلي للمتصفح فقط)
  useEffect(() => {
    if (!dbUser?.id || geoAlreadyAsked()) return
    requestBrowserGeo(dbUser.id, () => {})
  }, [dbUser?.id])

  // beacon تحليلات الزوار — يُرسَل مرة عند فتح التطبيق
  useEffect(() => {
    try {
      let sid = sessionStorage.getItem("dabia_sid")
      if (!sid) { sid = crypto.randomUUID(); sessionStorage.setItem("dabia_sid", sid) }
      fetch("/api/dabia/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sid,
          page: window.location.pathname || "/",
          referrer: document.referrer || null,
          userId: dbUser?.id ?? null,
        }),
        keepalive: true,
      }).catch(() => {})
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // فتح منتج تلقائياً إذا جاء المستخدم من رابط مشاركة مباشر.
  // مصدران: (1) معامل الاستعلام على الجذر /?p=ID (الرابط الجديد الأكثر متانة)،
  // (2) sessionStorage الذي يضعه مسار /p/[id] القديم (توافق خلفي للروابط القديمة).
  const [deepLinkProduct, setDeepLinkProduct] = useState<Product | null>(null)
  useEffect(() => {
    try {
      const queryId = new URLSearchParams(window.location.search).get("p")
      const pendingId = queryId || sessionStorage.getItem("dabia_open_product_id")
      if (!pendingId) return
      sessionStorage.removeItem("dabia_open_product_id")
      // إزالة المعامل من الرابط بعد قراءته حتى لا يُعاد فتح المنتج عند التنقّل
      if (queryId) {
        const clean = window.location.pathname + window.location.hash
        window.history.replaceState(null, "", clean || "/")
      }
      getProductById(pendingId).then(p => { if (p) setDeepLinkProduct(dbProductToProduct(p)) })
    } catch {}
  }, [])

  // تبويب "Pro" (لوحة الأعمال) مخصّص للحسابات التجارية فقط — كما في التطبيقات
  // العالمية التي تُظهر "لوحة احترافية" للحسابات التجارية/الشركات دون المشترين.
  // المشتري/الزائر يحصل على شريط تنقّل أنظف من 5 تبويبات.
  const isBusinessAccount = !!dbUser && dbUser.role !== "buyer"
  const navItems: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: "home",     label: "Home",     icon: <Home      className="h-5 w-5" /> },
    { key: "social",   label: "Social",   icon: <Users2    className="h-5 w-5" /> },
    { key: "discover", label: "Discover", icon: <Compass   className="h-5 w-5" /> },
    { key: "space",    label: "Space",    icon: <Layers    className="h-5 w-5" /> },
    ...(isBusinessAccount ? [{ key: "business" as Tab, label: "Pro", icon: <BarChart3 className="h-5 w-5" /> }] : []),
    { key: "profile",  label: "Profile",  icon: <User      className="h-5 w-5" /> },
  ]
  // لو كان التبويب المحفوظ "business" لحساب غير تجاري، نعيده للرئيسية
  const effectiveTab: Tab = tab === "business" && !isBusinessAccount ? "home" : tab

  return (
    // The shell was a phone frame at every size: sm:max-w-xl capped it at
    // 576px, so on a 1680px monitor the storefront was a narrow strip and a
    // nine-column grid gave 55px a tile. The frame is right for the Pi
    // Browser and stays up to lg; beyond that it opens out, which is the
    // only way the dense grid can actually show nine listings across.
    <div id="dabia-app-root" className={`flex flex-col bg-background text-foreground font-sans sm:max-w-xl lg:max-w-5xl xl:max-w-7xl sm:mx-auto sm:border-x sm:border-border ${effectiveTab === "social" ? "h-dvh overflow-hidden" : "min-h-dvh"}`}>
      {/* Header */}
      <header className="header-bar sticky top-0 z-30 flex items-center gap-2 px-4 py-3 pt-safe shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 shadow-sm shrink-0">
            <Hexagon className="h-4 w-4 text-black/80" strokeWidth={2.5} />
          </div>
          <span className="text-[15px] font-black tracking-tight" style={{ letterSpacing: "-0.025em" }}>Dabia</span>
          <span className="whitespace-nowrap rounded-md bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-black text-amber-600 dark:text-amber-400 border border-amber-400/20 tracking-wide">π NET</span>
        </div>

        {/* على الهاتف الضيّق كانت هذه الشارة تدفع زرّ «المزيد» خارج الشاشة وتوسّع الصفحة
            كلها؛ الشارة نفسها ظاهرة بجانب التحيّة تحتها. */}
        {tab === "home" && (
          <span className="ml-1 hidden min-[430px]:inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-400/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden />Live
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5 min-[390px]:gap-2">
          {/* Merchant Add Product — a primary action for sellers, so it stays. */}
          {dbUser && dbUser.role !== "buyer" && dbUser.status === "active" && (
            <Link href="/products/add">
              <button className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-400/10 hover:bg-emerald-400/20 text-emerald-400 transition-colors" title="Add Product">
                <Plus className="h-4 w-4" />
              </button>
            </Link>
          )}
          <button onClick={() => setShowSearch(true)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-secondary transition-colors" aria-label="Search">
            <Search className="h-4 w-4" />
          </button>
          {dbUser && (
            <Link href="/messages" className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-secondary transition-colors" aria-label={`Messages${dmUnread ? `, ${dmUnread} unread` : ""}`}>
              <MessageCircle className="h-4 w-4" />
              {dmUnread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] font-bold text-black">{dmUnread}</span>
              )}
            </Link>
          )}
          <button onClick={openNotifs} className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-secondary transition-colors" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
            <Bell className="h-4 w-4" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">{unread}</span>
            )}
          </button>

          {/* Overflow — theme, language, location and reels are set-once or
              occasional, so they live here instead of crowding the bar. */}
          <button onClick={() => setShowMore(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-secondary transition-colors"
            aria-label="More options" aria-haspopup="menu">
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {showMore && (
        <div className="fixed inset-0 z-50 flex items-start justify-end bg-black/50 backdrop-blur-sm pt-16 pr-3"
          onClick={() => setShowMore(false)} role="dialog" aria-label="More options">
          <div className="animate-slide-up w-56 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={e => e.stopPropagation()}>
            <button onClick={() => { toggleTheme(); setShowMore(false) }}
              className="flex w-full items-center gap-3 px-4 py-3 text-[13px] font-semibold hover:bg-secondary transition-colors">
              {isDarkMode ? <Moon className="h-4 w-4 text-amber-400" /> : <Sun className="h-4 w-4 text-amber-400" />}
              {isDarkMode ? "Dark mode" : "Light mode"}
            </button>
            <button onClick={() => { setShowLang(true); setShowMore(false) }}
              className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-[13px] font-semibold hover:bg-secondary transition-colors">
              <GoogleTranslateIcon size={16} />
              Language · ترجمة
            </button>
            <Link href="/reels" onClick={() => setShowMore(false)}
              className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-[13px] font-semibold hover:bg-secondary transition-colors">
              <Video className="h-4 w-4 text-amber-400" />
              Reels
            </Link>
            {dbUser && (
              <button onClick={() => { requestBrowserGeo(dbUser.id!, () => {}); setShowMore(false) }}
                className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-[13px] font-semibold hover:bg-secondary transition-colors">
                <MapPin className={`h-4 w-4 ${dbUser.country ? "text-blue-400" : "text-muted-foreground"}`} />
                {dbUser.country ? dbUser.country : "Set location"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main content */}
      <main className={`flex-1 ${effectiveTab === "social" ? "overflow-hidden p-0" : "overflow-y-auto px-4 pt-4"}`}>
        {effectiveTab === "home"     && <HomeTab />}
        {effectiveTab === "discover" && <DiscoverTab />}
        {effectiveTab === "social"   && <SocialTab />}
        {effectiveTab === "space"    && <SpaceTab />}
        {effectiveTab === "business" && <BusinessTab />}
        {effectiveTab === "profile"  && <ProfileTab />}
      </main>

      {/* Bottom nav */}
      <nav className="nav-bar sticky bottom-0 z-30 pb-safe shrink-0" aria-label="Main navigation">
        <div className="flex items-stretch">
          {navItems.map(item => {
            if (item.key === "social") return (
              <button key="social" onClick={() => setTab("social")}
                aria-current={effectiveTab === "social" ? "page" : undefined}
                aria-label="Social"
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[52px] py-2.5 transition-colors relative ${effectiveTab === "social" ? "text-teal-700 dark:text-teal-400" : "text-muted-foreground hover:text-foreground"}`}>
                {item.icon}
                <span className="text-[10px] font-medium">{item.label}</span>
                {effectiveTab === "social" && <span className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-teal-500" aria-hidden />}
              </button>
            )
            return (
              <button key={item.key} onClick={() => setTab(item.key)}
                aria-current={effectiveTab === item.key ? "page" : undefined}
                aria-label={item.label}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[52px] py-2.5 transition-colors relative ${effectiveTab === item.key ? "text-teal-700 dark:text-teal-400" : "text-muted-foreground hover:text-foreground"}`}>
                {item.icon}
                <span className="text-[10px] font-medium">{item.label}</span>
                {effectiveTab === item.key && <span className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-teal-500" aria-hidden />}
              </button>
            )
          })}
        </div>
      </nav>

      {/* Floating AI assistant — hidden on home to not block the product feed */}
      {tab !== "home" && <AIAssistant />}

      {/* جسر الموقع — يُخفى في الفيد ملء الشاشة حتى لا يعترض المحتوى */}
      <DiscoverFab hidden={effectiveTab === "social"} />

      {/* Overlays */}
      {showNotifs && <NotifPanel notifs={notifs} onClose={() => setShowNotifs(false)} />}
      {showSearch  && <SearchOverlay onClose={() => setShowSearch(false)} />}
      {showLang    && <LanguageModal onClose={() => setShowLang(false)} lang={lang} setLang={setLang} translating={translating} />}
      {deepLinkProduct && <ProductDetail product={deepLinkProduct} onClose={() => setDeepLinkProduct(null)} />}
      <PiBrowserGate />
    </div>
  )
}
