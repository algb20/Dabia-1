// ═══════════════════════════════════════════════════════════════════════════
// القاموس العربي لواجهة التطبيق — مكتوب يدوياً
//
// الترجمة الآلية تُترجم كل نصّ وحده بلا سياق، فتخرج الكلمات المفردة مشوّهة
// («Home» و«Live» و«Smart» و«Space» أوّل الضحايا). ما هنا يُستعمل أوّلاً، ولا
// يذهب إلى المترجم الآلي إلا ما ليس فيه: كلام المستخدمين وأسماء المنتجات.
//
// المفتاح هو النصّ الإنجليزي كما يظهر في الواجهة بعد إزالة الفراغات المحيطة.
// ═══════════════════════════════════════════════════════════════════════════
export const AR: Record<string, string> = {
  // التنقّل والرأس
  "Home": "الرئيسية", "Social": "المجتمع", "Discover": "اكتشف", "Space": "المساحة", "Profile": "حسابي",
  "Live": "مباشر", "LIVE": "مباشر", "Notifications": "الإشعارات", "Messages": "الرسائل", "Search": "بحث",
  "Good morning": "صباح الخير", "Good afternoon": "مساء الخير", "Good evening": "مساء الخير",
  "Best prices across Pi Network": "أفضل الأسعار على شبكة Pi",
  // الفئات والترتيب
  "All": "الكل", "Home & Living": "المنزل", "Electronics": "إلكترونيات", "Fashion": "أزياء", "Accessories": "إكسسوارات", "Health": "صحّة",
  "Art": "فنون", "Sports": "رياضة", "Beauty": "جمال", "Food": "أطعمة", "Books": "كتب", "Services": "خدمات",
  "Smart": "الأنسب", "Price": "السعر", "Rating": "التقييم", "Nearby": "الأقرب",
  "Near You": "بالقرب منك", "Change": "تغيير", "Set": "تحديد",
  "Set your location to see nearby listings": "حدّد موقعك لترى المنتجات القريبة",
  "Near You — Choose Location": "بالقرب منك — اختر الموقع",
  "Use my current location": "استخدم موقعي الحالي", "Detect automatically via GPS": "تحديد تلقائي عبر GPS",
  "Current selection": "الاختيار الحالي", "Current": "الحالي",
  "Every payment is held in escrow until you confirm the item arrived": "كل دفعة تبقى محجوزة في الضمان حتى تؤكّد وصول المنتج",
  "products": "منتجات", "No reviews yet": "لا تقييمات بعد", "Official": "رسمي", "New": "جديد",
  // المجتمع
  "For You": "لك", "Following": "تتابعهم", "Follow": "متابعة", "Followers": "المتابعون", "Buy": "شراء",
  "No posts yet — be the first!": "لا منشورات بعد — كن الأوّل!", "Follow people to see their posts": "تابع أشخاصاً لترى منشوراتهم",
  "Create Post": "إنشاء منشور", "Post": "نشر", "Posting…": "جارٍ النشر…", "Edit Post": "تعديل المنشور", "Delete Post": "حذف المنشور",
  "Pin to Profile": "تثبيت في حسابي", "Unpin Post": "إلغاء التثبيت", "Report Post": "إبلاغ عن المنشور",
  "Save changes": "حفظ التعديل", "Saving…": "جارٍ الحفظ…", "Cancel": "إلغاء", "Comments": "التعليقات",
  "That did not go through. Open Dabia in Pi Browser, sign in, and try again.": "لم تنجح العملية. افتح Dabia داخل Pi Browser وسجّل الدخول ثم أعد المحاولة.",
  // اكتشف والمساحة
  "Browse listings across Dabia": "تصفّح كل منتجات Dabia", "Top Trending": "الأكثر رواجاً", "0% ad influence": "بلا تأثير إعلاني",
  "Communities, live streams, auctions & group deals": "مجموعات وبثّ مباشر ومزادات وشراء جماعي",
  "Communities": "المجموعات", "Join brands & companies, or start your own community": "انضمّ إلى علامات وشركات، أو أنشئ مجموعتك",
  "Live Now": "يُبثّ الآن", "No live streams right now": "لا بثّ مباشر الآن",
  "Announcements": "الإعلانات", "No announcements yet": "لا إعلانات بعد", "Live Auctions": "المزادات", "Auctions are paused": "المزادات متوقّفة مؤقّتاً",
  "Coming soon": "قريباً", "Group Deals": "الشراء الجماعي", "Group deals are paused": "الشراء الجماعي متوقّف مؤقّتاً",
  "Bidding is built and ready, but it stays off until settlement has been through a full security review. We would rather open it late than open it wrong.": "المزايدة جاهزة، لكنّها تبقى متوقّفة حتى تكتمل المراجعة الأمنية للتسوية. نفضّل أن نفتحها متأخّرين على أن نفتحها ناقصة.",
  "Buying together at a lower price is built, and switches on alongside auctions once the same review is done.": "الشراء معاً بسعر أقلّ جاهز، ويُفعَّل مع المزادات بعد اكتمال المراجعة نفسها.",
  // المنتج والشراء
  "by": "من", "views": "مشاهدة", "sold": "مباع", "Prices": "الأسعار", "Info": "التفاصيل", "Reviews": "التقييمات", "reviews": "تقييمات", "review": "تقييم",
  "The only seller listing this": "البائع الوحيد لهذا المنتج",
  "No other seller has listed it yet, so there is nothing to compare against": "لم يعرضه بائع آخر بعد، فلا سعر للمقارنة",
  "Whichever offer you pick, the payment is held until you confirm the item arrived. If it never does, the money comes back to you.": "أيّاً كان العرض الذي تختاره، تبقى الدفعة محجوزة حتى تؤكّد الوصول. وإن لم يصل المنتج يعود المال إليك.",
  "Add Product / Service": "إضافة منتج أو خدمة", "Edit Product / Service": "تعديل منتج أو خدمة", "Publish Product": "نشر المنتج", "✓ Publish Product": "✓ نشر المنتج", "Save Changes": "حفظ التغييرات", "✓ Save Changes": "✓ حفظ التغييرات", "Product Published!": "نُشر المنتج!", "Offer ends at": "ينتهي العرض في", "Limited-Time Offer": "عرض لفترة محدودة", "(optional)": "(اختياري)",
  "Open your store": "افتح متجرك", "Sell on Dabia and get paid in Pi": "بِع على Dabia واقبض بـ Pi", "It is free and opens right away. The buyer's payment is held until delivery is confirmed.": "مجاني ويُفتح فوراً. يبقى مبلغ المشتري محجوزاً حتى يؤكّد الاستلام.", "Store name": "اسم المتجر", "Example: Maya Studio": "مثال: متجر مايا", "Selling rules": "شروط البيع", "Open my store": "افتح متجري", "Start Selling": "ابدأ البيع", "Sell for Pi only. No cash, bank transfer, card or other coins.": "البيع بـ Pi فقط، لا نقداً ولا بتحويل بنكي أو بطاقة أو عملات أخرى.", "Keep the whole sale inside Dabia. No outside links, phone numbers or chat apps in a listing.": "تتمّ عملية البيع كلها داخل Dabia، بلا روابط خارجية أو أرقام هواتف أو تطبيقات محادثة في الإعلان.", "No illegal, controlled or regulated goods, no counterfeits and no gambling.": "تُمنع السلع غير القانونية أو الخاضعة لترخيص، والسلع المقلّدة، والقمار.", "Do not sell or exchange Pi itself, Pi accounts or identity checks.": "يُمنع بيع عملة Pi نفسها أو استبدالها، وبيع حسابات Pi أو خدمات التوثيق.", "Use your own photos and describe the item honestly.": "استعمل صورك أنت، وصِف المنتج بصدق.", "Ship on time. You are paid in Pi after the buyer confirms delivery.": "اشحن في الموعد. تقبض بـ Pi بعد أن يؤكّد المشتري الاستلام.", "I am 18 or older": "عمري 18 سنة أو أكثر", "My Pi account is verified (KYC) and I have a Pi Wallet": "حسابي في Pi موثّق (KYC) ولديّ محفظة Pi", "I accept the selling rules above": "أوافق على شروط البيع أعلاه", "Choose a store name.": "اختر اسماً للمتجر.", "Keep the store name under 40 characters.": "اجعل اسم المتجر أقلّ من 40 حرفاً.", "This name can be mistaken for Pi Network or Dabia. Choose another one.": "قد يُظنّ أن هذا الاسم يخصّ Pi Network أو Dabia. اختر اسماً آخر.", "Choose a store name without links or contact details.": "اختر اسماً بلا روابط أو بيانات تواصل.", "Could not open your store. Please try again later.": "تعذّر فتح المتجر. حاول لاحقاً.", "Please sign in with Pi again, then retry.": "سجّل الدخول بـ Pi من جديد ثم أعد المحاولة.", "This account cannot open a store right now.": "لا يمكن لهذا الحساب فتح متجر الآن.", "Open your store first, then add products.": "افتح متجرك أولاً ثم أضف المنتجات.", "Listings cannot contain outside links. Keep the sale inside Dabia.": "لا يُسمح بروابط خارجية في الإعلان. أبقِ البيع داخل Dabia.", "Do not add chat apps or phone numbers. Buyers can message you in Dabia.": "لا تضع تطبيقات محادثة أو أرقام هواتف. يستطيع المشتري مراسلتك داخل Dabia.", "Sales on Dabia are paid in Pi only. Remove the other payment method.": "البيع على Dabia بـ Pi فقط. احذف طريقة الدفع الأخرى.", "Pi itself, Pi accounts and identity checks cannot be sold here.": "لا يُسمح ببيع عملة Pi أو حساباتها أو خدمات التوثيق هنا.", "Never ask for a wallet passphrase.": "لا تطلب العبارة السرية للمحفظة أبداً.", "This kind of item is not allowed on Dabia.": "هذا النوع من السلع غير مسموح على Dabia.", "Gambling and lotteries are not allowed on Dabia.": "القمار واليانصيب غير مسموحين على Dabia.", "Copies of branded goods are not allowed on Dabia.": "نسخ العلامات التجارية غير مسموحة على Dabia.",
  "Receive a test payment": "استلم دفعة تجريبية", "This helps Dabia get its Pi wallet approved. It uses test Pi with no real value, and costs you nothing.": "تساعد هذه الخطوة على اعتماد محفظة Dabia لدى Pi. تستعمل عملة Pi تجريبية بلا قيمة حقيقية، ولا تكلّفك شيئاً.", "Wallets paid": "المحافظ التي استلمت", "Receive test Pi": "استلم Pi التجريبي", "The test wallet is not set up yet.": "لم تُضبط محفظة الاختبار بعد.", "Your wallet already received its test payment.": "استلمت محفظتك دفعتها التجريبية من قبل.", "Done. The test payment is in your wallet.": "تمّ. الدفعة التجريبية في محفظتك.", "Open this page in Pi Browser.": "افتح هذه الصفحة في متصفّح Pi.", "Pi could not confirm who you are. Open this page in Pi Browser and try again.": "تعذّر على Pi التحقّق من هويتك. افتح الصفحة في متصفّح Pi وحاول من جديد.", "Pi could not create the payment. Open this page from the test app, and create a wallet in Pi Wallet first.": "تعذّر على Pi إنشاء الدفعة. افتح الصفحة من التطبيق التجريبي، وأنشئ محفظة في Pi Wallet أولاً.", "This key belongs to the real network. Use the test app's key.": "هذا المفتاح يخصّ الشبكة الحقيقية. استعمل مفتاح التطبيق التجريبي.", "The wallet seed does not match the test app's wallet.": "العبارة السرية لا تطابق محفظة التطبيق التجريبي.", "The test app's wallet has no test Pi yet.": "لا توجد Pi تجريبية في محفظة التطبيق التجريبي بعد.", "The test app's wallet does not have enough test Pi.": "رصيد Pi التجريبي في محفظة التطبيق لا يكفي.", "The test network did not accept the payment. Try again in a minute.": "لم تقبل شبكة الاختبار الدفعة. حاول بعد دقيقة.", "The payment was sent, but Pi has not confirmed it yet. Tap again in a minute.": "أُرسلت الدفعة لكن Pi لم تؤكّدها بعد. اضغط مجدّداً بعد دقيقة.", "The test network did not answer. Try again in a minute.": "لم تردّ شبكة الاختبار. حاول بعد دقيقة.",
  "Checkout is not open yet. You have not been charged.": "الشراء غير متاح بعد. لم يُخصم منك شيء.",
  "Professional Media": "صور وفيديو المنتج", "Photos (up to 5)": "الصور (حتى 5)", "The first photo is the cover.": "الصورة الأولى هي الغلاف.", "Cover": "الغلاف",
  "Short video (under 11 seconds)": "فيديو قصير (أقل من 11 ثانية)", "Tap to upload photos": "اضغط لرفع الصور", "Tap to upload video": "اضغط لرفع الفيديو", "Uploading…": "جارٍ الرفع…", "Video uploaded ✓": "رُفع الفيديو ✓",
  "The video must be shorter than 11 seconds.": "يجب أن يكون الفيديو أقصر من 11 ثانية.", "A listing can have up to 5 photos.": "الحدّ الأقصى 5 صور لكل منتج.", "This video cannot be played on this device.": "لا يمكن تشغيل هذا الفيديو على هذا الجهاز.",
  "Demo product": "منتج تجريبي", "Shown as an example. It is not for sale.": "معروض كمثال فقط، وليس للبيع.",
  "Similar Products": "منتجات مشابهة", "More Products": "منتجات أخرى", "Could not load products.": "تعذّر تحميل المنتجات.", "Try Again": "إعادة المحاولة", "Protected by escrow": "محميّ بالضمان", "Buy Now with Pi": "اشترِ الآن بـPi", "Sign in to buy": "سجّل الدخول للشراء",
  "Your rating": "تقييمك", "Submit Rating": "إرسال التقييم", "No reviews yet — be the first to rate this product.": "لا تقييمات بعد — كن أوّل من يقيّم هذا المنتج.",
  "Escrow": "ضمان", "Checkout": "إتمام الشراء", "Shipping details": "بيانات الشحن", "Shipping": "الشحن", "Arranged with seller": "يُتّفق عليه مع البائع",
  "Total": "المجموع", "Buyer protection:": "حماية المشتري:", "Processing…": "جارٍ المعالجة…", "Please fill all required (*) fields": "أكمل كل الحقول المطلوبة (*)",
  "your payment is held securely and only released to the seller after you confirm you received the order. Track it end-to-end with your order number.": "تبقى دفعتك محجوزة ولا تُحرَّر للبائع إلا بعد أن تؤكّد استلام الطلب. تابع طلبك برقمه خطوة بخطوة.",
  "Order placed!": "تمّ الطلب!", "Your payment is confirmed and the seller has been notified.": "تأكّدت دفعتك وأُبلغ البائع.",
  "Order number": "رقم الطلب", "Tap to copy": "اضغط للنسخ", "Copied ✓": "نُسخ ✓", "Done": "تمّ",
  "Track it anytime from": "تابعه متى شئت من", "Profile → My Orders": "حسابي ← طلباتي",
  // الطلبات
  "My Orders": "طلباتي", "Your orders": "طلباتك", "Orders": "الطلبات", "Order": "الطلب", "Order History": "سجلّ الطلبات", "History": "السجلّ",
  "No orders yet": "لا طلبات بعد", "Your purchases will appear here with live tracking": "ستظهر مشترياتك هنا مع التتبّع",
  "Placed": "أُنشئ", "Pending": "قيد الانتظار", "Confirmed": "مؤكَّد", "Preparing": "قيد التجهيز", "Shipped": "شُحن", "Delivered": "سُلّم", "Cancelled": "مُلغى", "Refunded": "مُسترَدّ",
  "all": "الكل", "pending": "قيد الانتظار", "confirmed": "مؤكَّد", "preparing": "قيد التجهيز", "shipped": "شُحن", "delivered": "سُلّم", "total": "المجموع",
  "Payment is held securely": "الدفعة محجوزة بأمان", "Released to the seller after you confirmed receipt.": "حُرّرت للبائع بعد تأكيدك الاستلام.",
  "Report a problem": "الإبلاغ عن مشكلة", "Submit dispute": "إرسال النزاع", "Submitting…": "جارٍ الإرسال…", "Dispute": "نزاع",
  "Item not received": "لم يصل المنتج", "Item not as described": "المنتج مخالف للوصف", "Damaged / defective": "تالف أو معيب", "Wrong item sent": "وصل منتج خاطئ", "Other": "سبب آخر",
  "Shipment": "الشحنة", "Carrier:": "شركة الشحن:", "Tracking:": "رقم التتبّع:", "Shipping to": "الشحن إلى", "Product": "المنتج",
  "✓ You were refunded.": "✓ أُعيد لك المال.", "Store Orders": "طلبات المتجر", "No orders here": "لا طلبات هنا",
  // الحساب
  "buyer": "مشترٍ", "Active": "نشط", "✓ active": "✓ نشط", "+ Add links": "+ أضف روابط", "Saved": "المحفوظات", "saved": "محفوظ", "Balance": "الرصيد", "Hide": "إخفاء", "Show": "إظهار",
  "View wallet →": "عرض المحفظة ←", "Saved Products": "المنتجات المحفوظة", "Invite & Earn": "ادعُ أصدقاءك", "Share App": "شارك التطبيق",
  "Hide My Location": "إخفاء موقعي", "Visible": "ظاهر", "Security": "الأمان", "Social Links": "روابط التواصل", "Settings": "الإعدادات", "Sign Out": "تسجيل الخروج",
  "No saved products yet": "لا منتجات محفوظة بعد", "Tap the bookmark icon on any product to save it here": "اضغط أيقونة الحفظ على أي منتج ليظهر هنا",
  "Account": "الحساب", "Signed in with Pi": "مسجّل الدخول بـPi", "Language": "اللغة", "Theme": "المظهر", "☀️ Light": "☀️ فاتح", "🌙 Dark": "🌙 داكن", "⚙️ System": "⚙️ تلقائي",
  "✓ Enabled": "✓ مفعّلة", "✗ Disabled": "✗ متوقّفة", "Privacy": "الخصوصية", "Save": "حفظ", "Saved!": "حُفظ!",
  "Terms & Conditions": "الشروط والأحكام", "Privacy Policy": "سياسة الخصوصية", "Refund & Shipping Policy": "سياسة الاسترداد والشحن", "Terms": "الشروط", "and": "و",
  "Account Verification": "التحقّق من الحساب", "Pi username": "اسم مستخدم Pi", "Pi Network ID": "هويّة Pi", "✓ Linked": "✓ مرتبط", "Not linked": "غير مرتبط", "Account Status": "حالة الحساب",
  "Delete All My Posts": "حذف كل منشوراتي", "Delete Account Permanently": "حذف الحساب نهائياً", "You have no posts to delete.": "لا منشورات لديك لحذفها.",
  "Could not delete your posts. Open Dabia in Pi Browser, sign in, and try again.": "تعذّر حذف منشوراتك. افتح Dabia داخل Pi Browser وسجّل الدخول ثم أعد المحاولة.",
  "Add your real links and choose exactly which ones show on your public identity card. Stored securely in your account — only you can edit these.": "أضف روابطك واختر ما يظهر منها في بطاقتك العامة. تُحفظ في حسابك، ولا يعدّلها سواك.",
  "Hidden — toggle on to show this link": "مخفيّ — فعّله ليظهر هذا الرابط", "✓ Visible on your public profile": "✓ ظاهر في حسابك العام", "Telegram": "تيليجرام", "Instagram": "إنستغرام",
  "Product Details": "تفاصيل المنتج", "Category": "الفئة", "Units Sold": "المباع", "Total Views": "المشاهدات", "Seller Country": "بلد البائع", "Algeria": "الجزائر",
  // المحفظة والرسائل
  "Dabia Balance": "رصيد Dabia", "Dabia Account Balance": "رصيد حسابك في Dabia", "Your in-app transaction balance, not a blockchain wallet address": "رصيد معاملاتك داخل التطبيق، وليس عنوان محفظة على السلسلة",
  "Connected as @": "متّصل باسم @", "Withdraw to Pi": "سحب إلى Pi", "Transaction History": "سجلّ المعاملات", "No transactions yet": "لا معاملات بعد",
  "No conversations yet": "لا محادثات بعد", "Open a seller or member's profile and tap Message to start chatting.": "افتح حساب بائع أو عضو واضغط «رسالة» لبدء المحادثة.",
  // المتجر
  "My Store": "متجري", "listed": "معروض", "Add": "إضافة", "Pending orders": "طلبات قيد الانتظار", "Total sales": "إجمالي المبيعات", "No products yet": "لا منتجات بعد", "Add Product": "إضافة منتج",
  "Merchant account required": "يلزم حساب تاجر", "Upgrade": "ترقية", "Edit Identity Card": "تعديل بطاقة الهويّة", "Tap to upload or change your photo": "اضغط لرفع صورتك أو تغييرها",
  "Bio / Short Description": "نبذة قصيرة", "Country": "البلد", "Used to show nearby products and services in your area": "لعرض المنتجات والخدمات القريبة منك", "Website / Store Link (optional)": "رابط الموقع أو المتجر (اختياري)", "Live Preview": "معاينة",
  // الدخول
  "Sign in to Dabia": "الدخول إلى Dabia", "Create your Dabia account": "أنشئ حسابك في Dabia", "One tap with your Pi identity": "بضغطة واحدة بهويّتك في Pi",
  "Your Pi account is your Dabia account": "حسابك في Pi هو حسابك في Dabia",
  "No email, no password to remember, nothing that can leak. Dabia verifies you through Pi Network and settles every order in Pi.": "لا بريد ولا كلمة سرّ ولا شيء يتسرّب. يتحقّق Dabia منك عبر شبكة Pi، ويُسوّي كل طلب بعملة Pi.",
  "Verified identity — your Pi username carries over, so buyers and sellers know who they are dealing with": "هويّة مؤكَّدة — يظهر اسمك في Pi، فيعرف المشتري والبائع مع من يتعاملان",
  "Pay and get paid in Pi, with the amount held until you confirm the order arrived": "ادفع واقبض بعملة Pi، ويبقى المبلغ محجوزاً حتى تؤكّد وصول الطلب",
  "Nothing to remember and nothing to steal — there is no password on your account": "لا شيء تحفظه ولا شيء يُسرق — حسابك بلا كلمة سرّ",
  "Welcome back, @": "أهلاً بعودتك @", "Continue with Pi": "المتابعة بـPi", "Create account with Pi": "إنشاء حساب بـPi", "Connecting to Pi…": "جارٍ الاتصال بـPi…", "Signing you in with Pi…": "جارٍ تسجيل دخولك بـPi…",
  "By continuing you agree to our": "بالمتابعة فأنت توافق على", "Open in Pi Browser": "افتح في Pi Browser", "You can sign in here, but paying with Pi needs": "يمكنك الدخول من هنا، لكنّ الدفع بـPi يحتاج", ", where your wallet is.": "حيث توجد محفظتك.",
  "Sign in to continue": "سجّل الدخول للمتابعة", "No email, no password — your Pi account signs you in": "لا بريد ولا كلمة سرّ — حسابك في Pi يكفي",
  "Everything you have bought, with its delivery status and dispute options.": "كل ما اشتريته مع حالة التوصيل وخيارات النزاع.",
  "Follow each order from payment to delivery": "تابع كل طلب من الدفع حتى التسليم", "Your Pi stays held until you confirm it arrived": "يبقى مالك محجوزاً حتى تؤكّد الوصول",
  "Your Pi link, your posts and your account, in one place.": "ارتباطك بـPi ومنشوراتك وحسابك في مكان واحد.", "Check that your account is linked to Pi": "تأكّد من ارتباط حسابك بـPi", "Delete your posts, or your whole account": "احذف منشوراتك أو حسابك كلّه",
  "Your Pi balance": "رصيدك من Pi", "What you have earned on Dabia, what is held in escrow, and your payout history.": "ما كسبته على Dabia، وما هو محجوز في الضمان، وسجلّ مدفوعاتك.",
  "Earnings released when buyers confirm delivery": "تُحرَّر الأرباح عندما يؤكّد المشتري الاستلام", "Every movement itemised in Pi": "كل حركة مفصّلة بعملة Pi",
  // منتجات البذور
  "Wireless Earbuds Pro": "سمّاعات لاسلكية Pro", "Smart Watch Pro": "ساعة ذكية Pro", "Yoga Mat Premium": "سجّادة يوغا فاخرة", "Coffee Maker Deluxe": "ماكينة قهوة Deluxe", "Organic T-Shirt": "قميص قطن عضوي", "Power Bank 20000mAh": "شاحن متنقّل 20000mAh",
}

// صيغ العدد العربية: 1 مفرد، 2 مثنّى، 3–10 جمع، وما فوقها مفرد.
const count = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n === 0 || (n >= 3 && n <= 10) ? `${n} ${few}` : `${n} ${many}`

const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^(\()?(\d+) reviews?(\))?$/, m => `${m[1] ?? ""}${count(+m[2], "تقييم واحد", "تقييمان", "تقييمات", "تقييماً")}${m[3] ?? ""}`],
  [/^(\d+)\+ products$/, m => `أكثر من ${m[1]} منتج`],
  [/^(\d+) products?$/, m => count(+m[1], "منتج واحد", "منتجان", "منتجات", "منتجاً")],
  [/^(\d+) orders?$/,   m => count(+m[1], "طلب واحد", "طلبان", "طلبات", "طلباً")],
  [/^(\d+) items?$/,    m => count(+m[1], "عنصر واحد", "عنصران", "عناصر", "عنصراً")],
  [/^(\d+) votes?$/,    m => count(+m[1], "صوت واحد", "صوتان", "أصوات", "صوتاً")],
  [/^(\d+) days? left$/, m => `بقي ${count(+m[1], "يوم واحد", "يومان", "أيام", "يوماً")}`],
  [/^(\d+)-day delivery$/, m => `التوصيل خلال ${count(+m[1], "يوم", "يومين", "أيام", "يوماً")}`],
  [/^(\d+)% profile strength ·$/, m => `اكتمال الحساب ${m[1]}% ·`],
  [/^Deleted (\d+) posts?\.$/, m => `حُذف ${count(+m[1], "منشور واحد", "منشوران", "منشورات", "منشوراً")}.`],
  [/^Qty (\d+)$/, m => `الكمية ${m[1]}`],
  [/^Place Order · Pay$/, () => "تأكيد الطلب · ادفع"],
]

export function translateAr(text: string): string | null {
  const key = text.trim()
  const hit = AR[key] ?? (() => {
    for (const [re, fn] of PATTERNS) { const m = key.match(re); if (m) return fn(m) }
    return null
  })()
  // الفراغات المحيطة جزء من التنسيق بين عقدتين متجاورتين — تُحفظ كما هي.
  return hit == null ? null : text.replace(key, () => hit)
}
