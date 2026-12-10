/**
 * English copy. Source: "Dune Prime 웹사이트 v4.4" (index.html, final T.en values).
 * The shape of this object is the contract every other language must satisfy.
 */
/** One section of the privacy policy: paragraphs, an optional list, then paragraphs after it. */
export interface PrivacySection {
  heading: string;
  body: string[];
  items?: string[];
  after?: string[];
}

export const en = {
  meta: {
    siteName: "Dune Prime Holiday Homes",
    home: {
      title: "Dune Prime Holiday Homes · Licensed holiday homes in Dubai",
      description:
        "Dune Prime Holiday Homes leases, furnishes and runs short-stay homes in Dubai, with a monthly statement for every home. DET Licence 1657365.",
    },
    story: {
      title: "Our story",
      description:
        "Why Dubai, and how Dune Prime runs every home: inspected in person, operated by our own team, reported every month.",
    },
    portfolio: {
      title: "All homes",
      description: "Every home Dune Prime has contracted in Dubai, with its current status.",
    },
    privacy: {
      title: "Privacy policy",
      description:
        "How Dune Prime Holiday Homes collects, uses and protects the personal data you share through this website.",
    },
    terms: {
      title: "Stay card terms of sale",
      description:
        "How Dune Prime stay cards are bought, how dates are requested and amounts deducted, and how refunds are recorded.",
    },
    vouchers: {
      title: "Stay cards",
      description:
        "A stay card is a US dollar balance for stays in our Dubai holiday homes, with dates requested later.",
    },
    stay: {
      title: "Book a stay",
      description:
        "Photos, nightly prices and availability of our furnished studios in Business Bay, Dubai.",
    },
    login: {
      title: "Log in",
      description: "Log in to your Dune Prime account.",
    },
    signup: {
      title: "Sign up",
      description: "Create a Dune Prime account.",
    },
    account: {
      title: "My account",
      description: "Your Dune Prime account.",
    },
    forgot: {
      title: "Forgot password",
      description: "Get a link to set a new password.",
    },
    reset: {
      title: "Set a new password",
      description: "Choose a new password for your Dune Prime account.",
    },
    verify: {
      title: "Confirm your email",
      description: "Finish creating your Dune Prime account.",
    },
    google: {
      title: "Finish signing up",
      description: "Create your Dune Prime account with Google.",
    },
    notFound: {
      title: "Page not found",
      body: "The page you are looking for does not exist or has moved.",
      back: "Back to the home page",
    },
  },

  nav: {
    stay: "Book a stay",
    vouchers: "Stay cards",
    login: "Log in",
    account: "My account",
    home: "Home",
    story: "Story",
    about: "About",
    homes: "Homes",
    operating: "How we operate",
    partners: "Partners",
    faq: "FAQ",
    inquiry: "Private inquiry",
    language: "Language",
    languageSoon: "Coming soon",
    menu: "Menu",
    skipToContent: "Skip to content",
    homeLink: "Dune Prime Holiday Homes, home",
  },

  banner: {
    text: "Our first villa is now under contract.",
    link: "Learn more →",
  },

  common: {},

  home: {
    hero: {
      title: "We run Dubai’s best stays as assets.",
      lead: "Cared for like homes, managed like assets. We lease, furnish and run luxury stays in Dubai, and every home reports its own numbers each month.",
      imageAlt: "Dubai Marina towers at dusk",
      primaryCta: "Partner with us",
      secondaryCta: "See our homes",
    },
    facts: [
      { title: "Licensed", body: "DET Licence 1657365, Vacation Homes Rental." },
      { title: "Operated", body: "Hosting, guest care and pricing run by our own team." },
      { title: "Reported", body: "One account and one monthly statement per home." },
    ],
    about: {
      title: "Comfort for guests. Trust for partners.",
      paragraphs: [
        "Dune Prime Holiday Homes leases and operates homes in well-connected parts of Dubai. Guests get a calm, well-kept place to stay. Partners get a business that is run with care and measured every month.",
        "We are an operator, not a fund, and we do not promise returns. We show how the work is done and let the results speak.",
      ],
      storyLink: "Read our story →",
      imageAlt: "Bright furnished bedroom with floor-to-ceiling windows",
    },
    principles: {
      title: "The rules we keep.",
      items: [
        {
          title: "Grow on proof",
          body: "What works in one home is proven in numbers before we apply it to the next.",
        },
        {
          title: "Separate books",
          body: "Each home has its own account and a monthly statement, so results can be compared clearly.",
        },
        {
          title: "Permits first",
          body: "Holiday-home permit, tenancy papers and building approval are in place before the first booking.",
        },
      ],
    },
    model: {
      title: "Four steps, in this order.",
      lead: "A home opens only when it is permitted, furnished and inspected. We add homes only at the pace our team and our numbers can support.",
      steps: [
        {
          title: "Secure",
          body: "We lease or acquire the apartment through a proper contract with the owner or developer.",
        },
        {
          title: "Prepare",
          body: "Furnishing, permits and building approval are all completed before the first booking.",
        },
        {
          title: "Operate",
          body: "We host through Airbnb, Booking.com and direct bookings, and handle cleaning and upkeep.",
        },
        {
          title: "Report",
          body: "Partners receive regular statements of bookings, costs and results.",
        },
      ],
      cta: "Partner & investor inquiry →",
    },
    gallery: {
      title: "Where we operate.",
      lead: "We focus on a few well-connected areas where guests already want to stay.",
      palm: {
        name: "Palm Jumeirah",
        body: "Beachfront villas and apartments, a short drive from Dubai Marina.",
      },
      loc: {
        name: "Downtown & Business Bay",
        body: "Burj Khalifa, Dubai Mall and the canal within minutes. Our first apartment is here.",
      },
      palmAlt: "Palm Jumeirah from above",
      locAlt: "Downtown Dubai skyline at sunset",
    },
    homes: {
      title: "Homes under contract.",
      lead: "Every home on record, its status stated plainly.",
      carouselLabel: "Homes under contract",
      previous: "Previous home",
      next: "Next home",
      slideLabel: "{current} of {total}",
      viewAll: "View all homes →",
      book: "Book a stay →",
      unit: {
        tag: "Apartment · Permitted",
        title: "Capital Bay Tower B, Unit 603",
        body: "A furnished apartment in Business Bay, a short walk from the canal and minutes from Downtown.",
        facts: ["Business Bay", "Furnished", "Permit approved"],
        imageAlt: "Furnished bedroom in Capital Bay Tower B, Unit 603",
      },
      villa: {
        tag: "Villa · Contracted",
        title: "Our first villa",
        body: "A private villa with its own pool, now under contract. Location and details follow once it opens.",
        facts: ["Villa", "Contracted", "Setup in progress"],
        imageAlt: "Private villa with pool",
      },
      nextHome: {
        tag: "Next home",
        title: "Your home could be next.",
        body: "We are adding homes in Business Bay, Downtown and Palm Jumeirah. Owners and brokers are welcome to talk to us.",
        cta: "Talk to us",
        imageAlt: "Furnished apartment with skyline view",
      },
    },
    operating: {
      title: "Every dirham, accounted for.",
      lead: "Each home runs as its own business, with its own account. Partners see the same clear statement every month.",
      items: [
        {
          title: "Revenue",
          body: "Nights booked, occupancy, average nightly rate and channel mix.",
        },
        {
          title: "Costs",
          body: "Cleaning, utilities, supplies, platform fees and rent, each backed by an invoice.",
        },
        {
          title: "Net result",
          body: "What the home earned after costs, in one line, in the same format every month.",
        },
        {
          title: "Records",
          body: "Permit, tenancy and building approval status, a maintenance log and guest ratings.",
        },
      ],
      cta: "Request our statement template →",
      statement: {
        eyebrow: "Sample statement",
        title: "Monthly statement",
        home: "One-bedroom apartment · Business Bay",
        period: "Sample month",
        revenue: "Revenue",
        nightsBooked: "Nights booked",
        nightsValue: "{booked} of {total}",
        occupancy: "Occupancy",
        averageRate: "Average nightly rate",
        gross: "Gross revenue",
        channels: "Channel mix",
        direct: "Direct",
        costs: "Costs",
        rent: "Rent",
        cleaning: "Cleaning",
        platformFees: "Platform fees",
        utilities: "Utilities",
        supplies: "Supplies",
        totalCosts: "Total costs",
        net: "Net result",
        records: "Records",
        permit: "Holiday-home permit",
        permitValid: "Valid",
        rating: "Guest rating",
        note: "Illustrative figures that show the format only. Not a forecast or a promise of returns.",
      },
    },
    partners: {
      title: "Built with people who know the ground.",
      paragraphs: [
        "We work with licensed brokers, building managers and developers, including EMIRARD. Agreements are written and reviewed by counsel.",
        "Owners, brokers and financial partners are welcome to write. Any financial participation is offered only under the applicable licences, after legal review.",
      ],
      imageAlt: "Yachts in Dubai Marina below the towers",
    },
    faq: {
      title: "Good questions, answered.",
      items: [
        {
          q: "Is Dune Prime a fund or an investment company?",
          a: "No. We are a short-stay operator. We do not sell investments or promise returns. Any financial participation is a separate matter, offered only under the applicable licences.",
        },
        {
          q: "Which licence do you operate under?",
          a: "Dune Prime Holiday Homes L.L.C., DET Commercial Licence 1657365, activity Vacation Homes Rental.",
        },
        {
          q: "How are results reported?",
          a: "A monthly statement per home with bookings, costs and net result, in the same format every time.",
        },
        {
          q: "What happens if tourism slows?",
          a: "We review each home every three months. A home can move to a long tenancy if short stays stop making sense.",
        },
        {
          q: "Are funds kept separate?",
          a: "Each home has its own account. The exact structure is confirmed with counsel and shared with partners in writing.",
        },
        {
          q: "How do I start a conversation?",
          a: "Use the inquiry form and choose Investor, Owner, Broker or Financial partner. A person replies, usually within the same day.",
        },
        {
          q: "What are the main risks?",
          a: "Occupancy and nightly rates move with the seasons and with tourism. Holiday-home rules can change, and an owner or building can withdraw approval. We plan for this with permits first, growth at a proven pace and quarterly reviews, but no outcome is guaranteed.",
        },
        {
          q: "Who runs the homes day to day?",
          a: "Our own team runs hosting, guest care, pricing and quality. Licensed local partners handle cleaning and maintenance to our standards.",
        },
        {
          q: "How are prices set?",
          a: "Each night is priced against demand, season and events, and rates are reviewed regularly across Airbnb, Booking.com and direct bookings.",
        },
        {
          q: "Can I see a home or the reporting before deciding?",
          a: "Yes. After a private inquiry we can arrange a visit and walk you through our monthly statement template. Financial details are shared in writing, only where the applicable rules allow.",
        },
      ],
    },
  },

  inquiry: {
    title: "Let’s talk.",
    lead: "Tell us whether you are an investor, an owner, a broker or a financial partner. A person replies, usually within the same day.",
    emailLabel: "Email",
    hours: "Replies 9:00 to 21:00, Gulf Standard Time.",
    tabs: { form: "Inquiry form", chat: "Chat with us" },
    chatIntro: "Ask about how we operate. For partnership details, we connect you with our team.",
    form: {
      name: "Name",
      email: "Email",
      type: "I am",
      phone: "Phone number",
      phoneCode: "Country code",
      phoneOther: "Other",
      phonePlaceholder: "e.g. 50 123 4567",
      phoneOtherPlaceholder: "+ country code and number",
      message: "Message",
      messagePlaceholder: "A few lines are enough.",
      consent: "I agree that Dune Prime may contact me about this inquiry.",
      privacyLink: "How we use your data",
      submit: "Send inquiry",
      submitting: "Sending…",
      types: {
        investor: "An investor",
        owner: "Owner",
        broker: "Broker or developer",
        financial_partner: "Financial partner",
        other: "Guest or other",
      },
      errors: {
        name: "Please enter your name.",
        email: "Please enter a valid email address.",
        phone: "Please enter a valid phone number.",
        consent: "Please confirm we may contact you.",
        failed: "Your message could not be sent. Please try again, or write to us directly.",
      },
    },
    thanks: { title: "Thank you.", body: "We have your message and will reply soon." },
  },

  auth: {
    login: {
      title: "Log in.",
      lead: "Use the email address and password of your account.",
      submit: "Log in",
      submitting: "Logging in…",
      noAccount: "No account yet?",
      signupLink: "Sign up",
      forgotLink: "Forgot your password?",
    },
    signup: {
      title: "Create an account.",
      lead: "Your email address is your login ID.",
      submit: "Sign up",
      submitting: "Creating your account…",
      consent: "I agree that Dune Prime may store these details to run my account.",
      haveAccount: "Already have an account?",
      loginLink: "Log in",
      sent: "Check your email. We have sent you what you need to continue. It can take a few minutes; look in your spam folder too.",
    },
    forgot: {
      title: "Forgot your password?",
      lead: "Enter your email address and we will send you a link to set a new one.",
      submit: "Send the link",
      submitting: "Sending…",
      sent: "If this address has an account, a link is on its way. Look in your spam folder too.",
      back: "Back to log in",
    },
    reset: {
      title: "Set a new password.",
      lead: "Choose a new password for your account.",
      submit: "Save and log in",
      submitting: "Saving…",
      again: "Ask for a new link",
    },
    verify: {
      title: "Confirm your email.",
      lead: "Enter the password you chose when you signed up.",
      submit: "Confirm",
      submitting: "Confirming…",
    },
    google: {
      button: "Continue with Google",
      or: "or",
      title: "Almost done.",
      lead: "Check the address and agree to create your account.",
      submit: "Create account",
      submitting: "Creating your account…",
    },
    account: {
      title: "My account.",
      loading: "Loading…",
      logout: "Log out",
    },
    fields: {
      name: "Name",
      email: "Email",
      password: "Password",
      passwordHint: "At least 10 characters.",
    },
    privacyLink: "How we use your data",
    errors: {
      googleFailed:
        "Google sign-in did not complete. Please try again, or use your email and password.",
      googleUnfinished:
        "This address has a sign-up that was not confirmed. Use the link we emailed you, or “Forgot your password?”.",
      name: "Please enter your name.",
      email: "Please enter a valid email address.",
      password: "Please enter a password of at least 10 characters.",
      consent: "Please confirm we may store your details.",
      credentials:
        "The email address or password is not correct. If you have not confirmed your email yet, check your inbox.",
      wrongPassword:
        "That is not the password chosen for this sign-up. If you did not choose it, use “Forgot your password?” to set your own.",
      expired: "This link has expired or was already used. Please ask for a new one.",
      spam: "The security check failed. Please try again.",
      rateLimited: "Too many attempts. Please try again later.",
      failed: "Something went wrong. Please try again.",
    },
  },

  vouchers: {
    title: "Stay cards.",
    lead: "A stay card is a balance in US dollars that you buy in advance. You request dates later, and when our team confirms a stay, its amount is deducted from the card.",
    steps: [
      "Log in and pay for a card with your credit or debit card on Stripe’s secure payment page.",
      "Request your dates in My account.",
      "Our team checks availability. A request is not a booking until we confirm it, and only then is an amount deducted.",
    ],
    cardName: "Stay card",
    value: "Card value",
    validity: "Validity from purchase, in months: {months}",
    terms: "Terms",
    agree: "I have read and agree to these terms and the terms of sale.",
    termsLink: "Read the terms of sale",
    buy: "Pay by card",
    buying: "Opening payment…",
    login: "Log in to buy",
    loading: "Loading…",
    empty: "No stay cards are on sale right now.",
    closed: "Online purchase is not open yet.",
    inquire: "Send us an inquiry",
    refundUsed:
      "Your account has already had its one 14-day refund. A card you buy now cannot be refunded under that rule.",
    errors: {
      dailyLimit:
        "An account can buy at most 2 stay cards per day (Dubai time). A payment page you opened and did not pay counts for about 35 minutes after opening.",
      agree: "Please agree to the terms first.",
      changed: "This card has changed. Please reload the page and check it again.",
      rateLimited: "Too many attempts. Please try again later.",
      failed: "Something went wrong. Please try again.",
    },
    mine: {
      title: "My stay cards",
      none: "You have no stay cards yet.",
      browse: "See stay cards",
      bought: "Thank you. Your stay card is ready.",
      processing:
        "We are checking your payment. This can take a minute; reload the page to see your stay card.",
      cardNumber: "Card number",
      balance: "Balance",
      states: {
        active: "Active",
        used: "No balance left",
        expired: "Expired",
        refunded: "Refunded",
        disputed: "On hold: payment disputed",
      },
      validUntil: "Last night you can book: {date}",
      history: "Stays, partner use and refunds",
      partnerUse: "Used on a partner platform: {partner}",
      deducted: "Deducted: {amount}",
      refunded: "Refunded to you: {amount}",
      request: "Request dates",
      requestHint:
        "Sending a request deducts nothing. Our team sets the amount when it confirms the stay.",
      checkIn: "Check-in date",
      nights: "Number of nights",
      note: "Note (guests, preferred home)",
      send: "Send request",
      sending: "Sending…",
      sent: "Request sent. Our team will contact you.",
      invalid:
        "These dates cannot be requested. Check the card balance and the last night you can book.",
      withdraw: "Withdraw",
      stay: "Check-in {date}, nights: {count}",
      stayStates: {
        requested: "Waiting for confirmation",
        confirmed: "Confirmed",
        declined: "Not available",
        cancelled: "Cancelled",
      },
    },
  },

  stay: {
    title: "Book a stay.",
    lead: "Choose your dates in one of our furnished studios in Business Bay, Dubai. Prices are per night, in UAE dirhams (AED). You can pay in AED or US dollars (USD).",
    rooms: {
      "elite-706": {
        name: "Elite Business Bay Residence, Unit 706",
        body: "A furnished open-plan studio with a balcony that looks over Business Bay.",
        facts: [
          "Business Bay, Dubai",
          "Furnished open-plan studio",
          "Balcony",
          "Compact kitchen, fridge and washing machine",
        ],
        photos: [
          "Studio with a bed, grey sofa and coffee table by the window",
          "Coffee table and bed facing the wall-mounted TV",
          "Bed with blue linen and a bedside lamp, the sofa behind it",
          "TV unit and mirror beside the bed and the window",
          "Sofa and coffee table, with the kitchen behind a wooden slat partition",
          "TV and dressing table, with a view through to the kitchen",
          "TV wall and mirror, with the fridge behind the wooden slats",
          "Grey sofa and oval coffee table",
          "Night view from the balcony over towers and the water in Business Bay",
          "Night view from the balcony of a tower with a lit screen and city lights",
        ],
      },
      "capital-603": {
        name: "Capital Bay Tower B, Unit 603",
        body: "A furnished open-plan studio in Business Bay with a balcony and a view of the skyline.",
        facts: [
          "Business Bay, Dubai",
          "Furnished open-plan studio",
          "Balcony",
          "Kitchen with oven, fridge and washing machine",
          "Bathroom with bathtub",
        ],
        photos: [
          "Bed, armchair and TV, with the balcony door behind",
          "Bed with a padded headboard and red cushions",
          "Bed, armchair and TV with the curtains drawn",
          "Dining table and chairs, TV and the door to the balcony",
          "View past the bed to the dining table and the entrance",
          "Bed, TV and armchair, with the kitchen beyond",
          "Dining table, TV and armchair across from the bed",
          "Bathroom with a bathtub, toilet and washbasin",
          "Daytime view of towers and the Dubai skyline",
          "View of a glass tower, low houses and roads",
          "Balcony with chairs and a wide opening to the view",
        ],
      },
    },
    gallery: {
      label: "Photos of {home}",
      show: "Show photo {current} of {total}: {photo}",
    },
    calendar: {
      title: "Dates and prices",
      previous: "Previous month",
      next: "Next month",
      pickCheckIn: "Choose your check-in date.",
      pickCheckOut: "Check-in {date}. Now choose your check-out date (up to {max} nights).",
      unavailable: "not available",
      checkOutOnly: "check-out only",
      checkIn: "Check-in",
      checkOut: "Check-out",
      nights: "Nights",
      total: "Total",
      clear: "Clear dates",
    },
    note: "Note to our team (optional)",
    payIn: "Pay in",
    termsTitle: "Booking terms",
    terms: [
      "You pay the full amount when you book, in UAE dirhams (AED) or US dollars (USD) as you choose, by card on Stripe’s secure payment page. A refund is made in the currency you paid in.",
      "If you ask to cancel at least {days} days before check-in, we refund the full amount. Later cancellations are not refunded.",
      "To cancel, send a 1:1 inquiry from My account.",
      "If we cancel your booking, we refund the full amount.",
      "Our team sends you arrival details before your stay.",
    ],
    agree: "I have read and agree to these booking terms.",
    pay: "Pay by card",
    paying: "Opening payment…",
    login: "Log in to book",
    loading: "Loading…",
    closed: "Online booking is not available for this home yet.",
    inquire: "Send us an inquiry",
    errors: {
      agree: "Please agree to the booking terms first.",
      taken:
        "Some of these nights have just been taken. The calendar is updated; please choose again.",
      changed: "The price has changed. The calendar is updated; please check it and choose again.",
      limit: "You have too many unpaid bookings open. Please try again in about 35 minutes.",
      invalid: "These dates cannot be booked. Please choose again.",
      rateLimited: "Too many attempts. Please try again later.",
      unavailable: "Online booking is not available right now. Please try again later.",
      failed: "Something went wrong. Please try again.",
    },
    mine: {
      title: "My bookings",
      none: "You have no bookings yet.",
      browse: "Book a stay",
      booked: "Thank you. Your stay is booked.",
      processing:
        "We are checking your payment. This can take a minute; reload the page to see your booking.",
      cancelHint:
        "To cancel, send a 1:1 inquiry below with the home and dates. It is refunded in full if you ask at least {days} days before check-in, and not refunded after that.",
      dates: "{from} to {to}",
      nights: "Nights: {count}",
      total: "Total: {amount}",
      refunded: "Refunded to you: {amount}",
      states: {
        confirmed: "Confirmed",
        cancelled: "Cancelled",
        conflict: "These dates were no longer free. We will refund you.",
      },
    },
  },

  memberInquiries: {
    loading: "Loading your cards…",
    loadFailed: "Your cards could not be loaded, so you cannot send yet. Please reload the page.",
    title: "1:1 inquiry",
    hint: "Ask our team a question or ask for a refund. For a refund, choose the card. Our answer appears here; we do not send it by email.",
    card: "Stay card (optional)",
    noCard: "No card",
    message: "Your message",
    send: "Send inquiry",
    sending: "Sending…",
    sent: "Inquiry sent. Our answer will appear here.",
    rateLimited: "Too many attempts. Please try again later.",
    failed: "Something went wrong. Please try again.",
    history: "My inquiries",
    sentOn: "Sent {date}",
    waiting: "Waiting for an answer",
    answered: "Answered",
    answer: "Our answer",
  },

  story: {
    hero: {
      title: "Wake up above the city.",
      lead: "A canal at sunset, a skyline that never stops growing, and a home that is ready when you arrive.",
      imageAlt: "Business Bay canal at sunset",
    },
    team: {
      eyebrow: "Our team",
      title: "The people behind every stay.",
      paragraphs: [
        "A multinational team in Dubai runs every home: hosting, guest care, housekeeping, pricing and reporting.",
        "The same people who inspect a home before we take it on run it once it opens. Guests and partners deal with one team, from first visit to monthly statement.",
      ],
      imageAlt: "The Dune Prime team",
    },
    scenes: {
      evenings: { title: "Evenings that glow.", imageAlt: "Dubai Marina towers at dusk" },
      sunsets: {
        title: "Sunsets worth planning a trip around.",
        imageAlt: "Downtown Dubai skyline at sunset",
      },
      coastline: { title: "A coastline shaped by ambition.", imageAlt: "Palm Jumeirah from above" },
      water: { title: "Water in every direction.", imageAlt: "Dubai Marina" },
    },
    intro: {
      title: "A city built for visitors.",
      paragraphs: [
        "Dubai was built to welcome people from everywhere. Business Bay sits beside Downtown and the canal, and fills with tourists, business travellers and long stays all year.",
        "Dune Prime starts from a simple idea: if guests are already coming, a home should be run as well as a good hotel, and its books as clearly as a good company’s. So we started with one home, and we grow only as fast as the results allow.",
      ],
    },
    plan: {
      label: "2027 plan",
      items: [
        { value: "50", label: "Homes planned for 2027" },
        { value: "AED 3.7M", label: "Projected revenue in 2027" },
        { value: "AED 73K", label: "Average annual revenue per home" },
      ],
      note: "2027 plan. Projections based on our assumptions; not guaranteed.",
    },
    market: {
      label: "Dubai market",
      items: [
        { value: "AED 918B", label: "Dubai property transactions in 2025" },
        { value: "19.6M", label: "International visitors in 2025" },
        { value: "0%", label: "Personal income tax in the UAE" },
      ],
      note: "Sources: Dubai Land Department, Dubai Media Office, Dubai Department of Economy and Tourism, UAE government portal. Figures as cited in our business plan; not a forecast of Dune Prime’s results.",
    },
    inspect: {
      title: "We see it with our own eyes.",
      lead: "Before a home joins Dune Prime, our team visits it in person. Once it opens, the same team runs it.",
      items: [
        {
          title: "Inspected in person",
          body: "We walk every home, check the building and the details, and only then decide.",
        },
        {
          title: "Run by our own team",
          body: "Hosting, guest care and pricing stay in-house; cleaning partners work to our standard.",
        },
        {
          title: "First villa contracted",
          body: "Beyond apartments, our first villa is under contract. Photos and details follow once it is ready.",
        },
      ],
      imageAlt: "Villas on Palm Jumeirah",
    },
    reviews: {
      title: "What guests say.",
      items: [
        "“Clean, calm, exactly as described. The host replied within minutes.”",
        "“A good base for a work trip. Quiet at night, close to everything.”",
        "“Simple check-in and a kitchen that had everything we needed.”",
      ],
      note: "Sample comments, to be replaced with verified guest reviews.",
    },
    cta: { title: "Your view is waiting." },
  },

  portfolio: {
    title: "All homes.",
    lead: "Every home we have contracted, with its current status.",
  },

  cookies: {
    label: "Cookie consent",
    body: "We use analytics cookies to understand how visitors use this site. They are only set if you accept. You can change your choice at any time.",
    accept: "Accept",
    decline: "Decline",
    more: "Privacy policy",
  },

  terms: {
    title: "Terms of sale.",
    updated: "Last updated: 8 December 2026",
    lead: "These terms apply when you buy a stay card from Dune Prime Holiday Homes on this website.",
    sections: [
      {
        heading: "Who sells the card",
        body: [
          "Dune Prime Holiday Homes L.L.C. (“Dune Prime”, “we”), a holiday home operator in Dubai, United Arab Emirates (DET Licence No. 1657365).",
          "For any question about a stay card, write to hello@dunepr.com.",
        ],
      },
      {
        heading: "What a stay card is",
        body: [
          "A stay card is an online card holding a balance in US dollars, paid in advance, for stays in our homes. It can also be used on partner platforms, as described below. A card’s value is a whole number of US dollars, shown with the card, and its price equals its value. Each card has its own card number.",
          "Each card shows its value, validity and own terms, including cancellation and homes. If those terms differ from this page, the card’s terms apply, except for the purchase limit and the refund rules on this page. What you agreed to when you paid does not change if we later edit the product.",
          "A stay card is not a booking for particular dates.",
          "The card belongs to the account that bought it. The card number identifies it; requesting dates on this website needs that account.",
        ],
      },
      {
        heading: "Buying and paying",
        body: [
          "You need an account to buy. Prices are in US dollars (USD) and are paid by credit or debit card on Stripe’s payment page.",
          "Your stay card is issued once Stripe confirms the payment. It then appears in My account and we email you. Your card issuer may apply its own exchange rate or fees.",
          "Each account can buy at most 2 stay cards per day (Dubai calendar day). A payment page that you opened and have not paid counts towards this for about 35 minutes after opening.",
        ],
      },
      {
        heading: "Validity",
        body: [
          "Validity runs from the payment date in Dubai for the number of months shown for the card. My account shows the last night you can book.",
          "Every night of a stay must start on or before that day. Stays can no longer be requested after it.",
        ],
      },
      {
        heading: "Requesting dates and deductions",
        body: [
          "Request a check-in date and a number of nights in My account. The card must have a balance. Our team checks availability and contacts you.",
          "A request is not a booking until we confirm it, and the dates you ask for may not be available. A request deducts nothing, and you can withdraw one that we have not decided yet.",
          "When we confirm a stay, our team sets its amount and deducts it from the card balance. The amount cannot be more than the balance. We may also record on your card a stay arranged with you outside this website.",
          "If a confirmed stay is cancelled in our records, its amount returns to the card balance. To change or cancel a confirmed stay, write to us; the card’s terms apply.",
        ],
      },
      {
        heading: "Use on partner platforms",
        body: [
          "A stay card can be used on partner platforms. You enter its card number (serial number) there, then the code that we email to the buyer. This moves the whole remaining balance of the card to that platform. Date requests still waiting for our answer are then cancelled.",
          "A card used this way, even once, cannot be refunded.",
        ],
      },
      {
        heading: "Refunds and payment disputes",
        body: [
          "If you ask within 14 days of payment, and nothing has been deducted from the card, nothing of it has been refunded and it has not been used on a partner platform, we refund 95% (a 5% fee is kept) and the card is cancelled. Nothing of a cancelled card can be used.",
          "To ask, send a 1:1 inquiry in My account and choose the card. The 14 days end with the 14th day after the payment date, Dubai time. What counts is the day you send the inquiry, not the day we make the refund.",
          "One such refund per account. After it, other cards of that account cannot be refunded under this rule.",
          "Otherwise we refund only for a problem on our side, and never a card that has been used on a partner platform. Such a refund is no more than the unused balance and reduces it; a card refunded in full can no longer be used. All refunds are returned through Stripe.",
          "While the payment for a card is disputed, the card is on hold. If the dispute is not decided in our favour, the card stays blocked.",
        ],
      },
      {
        heading: "Personal data",
        body: ["Our privacy policy explains what we record when you buy and use a stay card."],
      },
    ] as PrivacySection[],
  },

  privacy: {
    title: "Privacy policy.",
    updated: "Last updated: 10 December 2026",
    lead: "This policy explains what personal data Dune Prime Holiday Homes collects through this website, why, and the choices you have.",
    sections: [
      {
        heading: "Who we are",
        body: [
          "Dune Prime Holiday Homes L.L.C. (“Dune Prime”, “we”) is a holiday home operator in Dubai, United Arab Emirates, licensed by the Dubai Department of Economy and Tourism (DET Licence No. 1657365). We are responsible for the personal data described here.",
          "For any question about this policy or your data, write to hello@dunepr.com.",
        ],
      },
      {
        heading: "What we collect",
        body: ["When you send an inquiry, we receive:"],
        items: [
          "your name, email address and, if you give it, your phone number;",
          "who you are (investor, owner, broker, financial partner or other) and your message;",
          "the time you agreed to be contacted, the page you sent it from, and how you reached the site (for example a link or campaign tag).",
        ],
        after: [
          "To keep our forms free of spam, Cloudflare Turnstile checks each visit for automated activity, and our server briefly records IP addresses to limit repeated submissions. If you accept analytics cookies, Google Analytics also records how you use the site (see Cookies below).",
          "If you create an account, we also receive your name, email address and password (stored only as a one-way hash) and the time you agreed and signed up. Our server briefly records IP addresses to limit repeated sign-up, log-in and password-reset attempts. If you continue with Google, Google gives us your name, email address and an account identifier; we do not receive your Google password.",
          "If you buy a stay card, we record what you bought, its card number, the amount, the time you agreed to its terms, the dates and notes you send us, and the amounts deducted or refunded. You pay on Stripe’s page: we give Stripe your email address, Stripe receives your card details, and we do not receive your credit or debit card number. If you use a card on a partner platform, we record the platform’s name, its reference number for the transaction, the amount and the time.",
          "If you book a stay, we record the home, the dates, your note, the amount, the time you agreed to the booking terms, and any cancellation or refund. You pay on Stripe’s page: we give Stripe your email address, Stripe receives your card details, and we do not receive your credit or debit card number.",
          "We keep a copy of the emails our team sends you about an inquiry or a stay card, for as long as we keep that inquiry or purchase.",
          "If you send a 1:1 inquiry in My account, we store your message, the stay card you chose, the time you sent it and our answer. We keep them until you ask us to delete them or your account.",
        ],
      },
      {
        heading: "How we use it",
        body: [],
        items: [
          "to reply to your inquiry and continue the conversation you started, usually by email or phone;",
          "to send you an automatic confirmation that we received your message;",
          "to keep the website and the form secure;",
          "with your consent, to understand how the site is used and improve it;",
          "to create and run your account, if you sign up, including emails to confirm your address and reset your password;",
          "to take payment for stay cards, issue them and arrange your stays.",
          "to take payment for bookings and arrange your stays.",
        ],
        after: [
          "We rely on the consent you give in the inquiry and sign-up forms and in the cookie banner, on our legitimate interest in keeping the site secure, and on legal obligations where they apply. We do not sell your data or use it for advertising.",
          "When you buy a stay card or book a stay, we also rely on our contract with you.",
        ],
      },
      {
        heading: "Who we share it with",
        body: [
          "Only with service providers that work for us and process data on our instructions: Google (Google Analytics, if you accept), Hostinger (our mailbox), Resend (sending automatic emails), Stripe (card payments), Railway (the server that receives the forms and the database that stores inquiries and accounts) and Cloudflare (website delivery and spam protection). We may also share data with professional advisers under confidentiality, or with authorities when the law requires it. If you choose to sign in with Google, Google handles that sign-in under its own privacy policy.",
          "Some of these providers process data outside the United Arab Emirates, for example in the United States or the European Union. We use providers that apply recognised safeguards to such transfers.",
        ],
      },
      {
        heading: "How long we keep it",
        body: [
          "We keep inquiries while we are in contact with you and for up to 24 months after our last contact, then delete them, unless a longer period is required by law or you become a partner, in which case our agreement applies.",
          "We keep an account until you ask us to delete it; write to hello@dunepr.com.",
          "We keep stay card purchases, bookings and stays for as long as accounting and tax law requires, even if you ask us to delete your account.",
        ],
      },
      {
        heading: "Cookies",
        body: [
          "We do not use advertising cookies. Analytics cookies (Google Analytics) are only set after you select Accept in the cookie banner; if you decline, none are set. Cloudflare may set a strictly necessary security cookie to protect our forms. If you choose a language from the menu, a cookie remembers that choice for one year. You can change your choice at any time with “Cookie settings” at the bottom of every page.",
          "If you log in, two strictly necessary cookies keep you signed in for up to 12 hours. Signing in with Google also uses a necessary cookie for up to 15 minutes.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          "Under the UAE Personal Data Protection Law and, where it applies, the EU GDPR, you can ask to see the personal data we hold about you, to correct or delete it, to restrict or object to its use, and to withdraw your consent at any time. Write to hello@dunepr.com and we will reply within 30 days. You may also complain to the data protection authority in your country.",
        ],
      },
      {
        heading: "Security",
        body: [
          "The site is served over an encrypted connection (HTTPS), access to inquiries and accounts is limited to our team, and the forms are protected against automated abuse. No method of transmission is completely secure, but we take reasonable care to protect your data.",
        ],
      },
      {
        heading: "Changes to this policy",
        body: [
          "We may update this policy as our services change. The date at the top shows when it was last revised.",
        ],
      },
    ] as PrivacySection[],
  },

  footer: {
    about: "Luxury stays in Dubai, run as assets.",
    explore: "Explore",
    company: "Company",
    contact: "Contact",
    location: "Dubai, United Arab Emirates",
    licence: "DET Licence No. 1657365",
    disclaimer:
      "Dune Prime is a licensed short-stay operator in Dubai. We welcome conversations with investors and partners. Any participation is discussed privately, offered only under applicable licences and after legal review, and is not a promise of returns. 2027 figures are projections. Availability, prices and permit status are confirmed on inquiry.",
    credits:
      "Photos: Norlando Pobre (CC BY 2.0), Francisco Anzola (CC BY 2.0), giggel (CC BY 3.0), Iwona Rege (CC BY-SA 4.0), via Wikimedia Commons.",
    licensedBy: "Licensed by the Dubai Department of Economy and Tourism, Vacation Homes Rental",
    rights: "All rights reserved.",
    privacy: "Privacy policy",
    terms: "Terms of sale",
    cookieSettings: "Cookie settings",
  },
};

export type Catalog = typeof en;
