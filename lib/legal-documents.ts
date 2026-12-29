import type { Locale } from "@/lib/i18n/locale";

type LegalText = Record<Locale, string>;
type LegalSection = {
  title: LegalText;
  paragraphs: readonly LegalText[];
  links?: readonly { label: LegalText; href: string }[];
};

export const LEGAL_REVISION = "2026-12-29";
export const legalRevisionLabel: LegalText = {
  ru: "Редакция от 29 декабря 2026 года",
  en: "Last updated December 29, 2026",
};

const repository = "https://github.com/unfortunately1337/Eclipse-Messenger";

// Both entry points render these full documents, including both language versions.
export const legalDocuments: readonly { title: LegalText; sections: readonly LegalSection[] }[] = [
  {
    title: { ru: "Условия использования Eclipse", en: "Eclipse Terms of Use" },
    sections: [
      {
        title: { ru: "1. О сервисе, операторе и принятии условий", en: "1. The service, operator and acceptance" },
        paragraphs: [
          {
            ru: "Настоящие условия регулируют использование веб-мессенджера Eclipse, размещённого на eclip.su, а также сопутствующих интерфейсов, API, звонков, профилей, сообществ, историй, опросов, ботов и системы виртуальных подарков (далее — «Сервис»). Регистрируясь, входя в аккаунт или продолжая пользоваться Сервисом после публикации новой редакции, вы принимаете настоящие условия и подтверждаете, что ознакомились с Политикой конфиденциальности ниже.",
            en: "These terms govern your use of the Eclipse web messenger hosted at eclip.su, including its associated interfaces, APIs, calls, profiles, communities, stories, polls, bots and virtual gift features (the \"Service\"). By registering, signing in or continuing to use the Service after a revised edition is published, you accept these terms and acknowledge that you have read the Privacy Policy below.",
          },
          {
            ru: "Если вы не согласны с какой-либо частью условий или Политики конфиденциальности, не создавайте аккаунт и прекратите использование Сервиса. Используйте Eclipse только в том случае, если вы обладаете необходимой право- и дееспособностью по применимому к вам законодательству; если требуется согласие родителя или законного представителя, получите его до начала использования.",
            en: "If you disagree with any part of these terms or the Privacy Policy, do not create an account and stop using the Service. Use Eclipse only if you are legally eligible to enter into these terms under the laws applicable to you; where parental or legal-guardian consent is required, obtain it before using the Service.",
          },
          {
            ru: "Eclipse является открытым проектом, находящимся в активной разработке. Самостоятельные и сторонние установки, развёрнутые из исходного кода на иных доменах или серверах, управляются собственными операторами и могут иметь отличающиеся условия, состав функций, настройки безопасности и правила обработки данных.",
            en: "Eclipse is an open-source project under active development. Self-hosted and third-party installations deployed from the source code on other domains or servers are run by independent operators and may have different terms, feature sets, security configurations and data practices.",
          },
        ],
      },
      {
        title: { ru: "2. Аккаунты, мультиаккаунт, вход и безопасность", en: "2. Accounts, multi-account access, sign-in and security" },
        paragraphs: [
          {
            ru: "Для регистрации и входа используются адрес электронной почты, пароль, одноразовые коды подтверждения и, если включена пользователем, двухфакторная аутентификация (2FA). Поддерживаются смена адреса электронной почты с подтверждением, вход на новом устройстве с помощью QR-кода, а также одновременное подключение и переключение до трёх аккаунтов в рамках одной браузерной сессии.",
            en: "Registration and sign-in use an email address, password, one-time verification codes and, when enabled by the user, two-factor authentication (2FA). Eclipse supports confirmed email changes, QR-code sign-in on another device, and connecting and switching between up to three accounts within the same browser session.",
          },
          {
            ru: "Вы несёте ответственность за сохранность пароля, доступа к электронной почте, кодов входа, средств 2FA, токенов ботов и всех действий, совершённых через ваши аккаунты и активные сессии. Никогда не сканируйте QR-коды входа, полученные от третьих лиц или из ненадёжных источников: подтверждение QR-входа предоставляет другому устройству доступ к аккаунту. Регулярно проверяйте список активных сессий и завершайте незнакомые.",
            en: "You are responsible for safeguarding your password, email access, sign-in codes, 2FA methods, bot tokens and all activity carried out through your accounts and active sessions. Never scan sign-in QR codes sent by third parties or from untrusted sources: approving a QR sign-in grants another device access to your account. Review your active sessions regularly and terminate unfamiliar ones.",
          },
          {
            ru: "При подключении нескольких аккаунтов в одном браузере выход из одного аккаунта или передача устройства другому человеку не всегда очищают данные остальных аккаунтов и локальное хранилище. На общих устройствах завершайте все сессии и очищайте данные сайта. Восстановление доступа и истории переписки зависит от доступных способов подтверждения и сохранности криптографических ключей; восстановление любой переписки не гарантируется.",
            en: "When multiple accounts are connected in one browser, signing out of one account or handing the device to someone else may not clear the other accounts or local storage. On shared devices, terminate all sessions and clear site data. Account and message-history recovery depends on available verification methods and retained cryptographic keys; recovery of every conversation is not guaranteed.",
          },
        ],
      },
      {
        title: { ru: "3. Допустимое использование и ограничения", en: "3. Acceptable use and enforcement" },
        paragraphs: [
          {
            ru: "Запрещено использовать Сервис для мошенничества, фишинга, спама, массовой нежелательной рассылки, угроз, травли, шантажа, подмены личности, распространения материалов сексуальной эксплуатации детей (CSAM/CSAE), вредоносного ПО, публикации чужих персональных данных без законного основания, нарушения авторских или иных прав третьих лиц, а также любых других действий, нарушающих применимое законодательство.",
            en: "You must not use the Service for fraud, phishing, spam, unsolicited bulk messaging, threats, harassment, extortion, impersonation, distribution of child sexual exploitation material (CSAM/CSAE), malware, unlawful publication of others' personal data, infringement of copyright or other third-party rights, or any other conduct violating applicable law.",
          },
          {
            ru: "Запрещены попытки несанкционированного доступа к чужим аккаунтам, перебора паролей и кодов, сбора закрытых данных, обхода ограничений частоты запросов (rate limits), вмешательства в работу протоколов шифрования, атак типа «отказ в обслуживании», эксплуатации уязвимостей и любой иной дестабилизации инфраструктуры. Нельзя создавать множественные или автоматизированные аккаунты для обхода лимитов, блокировок либо злоупотребления приветственными и подарочными акциями.",
            en: "Attempting unauthorized access to others' accounts, brute-forcing passwords or codes, harvesting private data, bypassing rate limits, tampering with encryption protocols, launching denial-of-service attacks, exploiting vulnerabilities or otherwise destabilizing infrastructure is prohibited. You must not create duplicate or automated accounts to bypass limits, bans or promotional gift eligibility.",
          },
          {
            ru: "Использование ботов и автоматизации через документированный API допускается при соблюдении прав доступа, ограничений частоты запросов и настоящих условий. Изучать открытый исходный код и тестировать собственную локальную установку разрешено; проверка безопасности, нагрузочное тестирование или вмешательство в работу рабочего сервиса eclip.su, способные затронуть других пользователей, требуют предварительного разрешения оператора.",
            en: "Bots and automation through the documented API are permitted subject to access controls, rate limits and these terms. Studying the open-source code and testing your own local installation are allowed; security testing, load testing or probing the live eclip.su service in ways that could affect other users require prior permission from the operator.",
          },
          {
            ru: "При выявлении нарушений, злоупотреблений, спама или угрозы безопасности доступ к отдельным функциям (отправке сообщений, звонкам, историям, подаркам, созданию сообществ или ботов) либо ко всему аккаунту может быть временно или постоянно ограничен, а соответствующий контент — удалён в пределах технических возможностей Сервиса. Администраторы групп и каналов вправе устанавливать дополнительные правила своих сообществ, если они не противоречат настоящим условиям и закону.",
            en: "In response to violations, abuse, spam or security threats, access to specific features (messaging, calls, stories, gifts, community creation or bots) or to the entire account may be temporarily or permanently restricted, and offending content may be removed within the Service's technical capabilities. Group and channel administrators may establish additional community rules consistent with these terms and applicable law.",
          },
        ],
      },
      {
        title: { ru: "4. Пользовательский контент, чаты, истории, опросы и удаление", en: "4. User content, chats, stories, polls and deletion" },
        paragraphs: [
          {
            ru: "Все права на ваши сообщения, фотографии, видео, кружки, голосовые сообщения, аудиозаписи, документы, истории, опросы, подписи, оформление профиля (аватар, баннер, описание, музыка, эмодзи-статус) и иные материалы остаются у вас или соответствующих правообладателей. Размещая или отправляя материалы через Сервис, вы предоставляете оператору ограниченное разрешение на их хранение, передачу, шифрование или расшифровку в рамках выбранного режима чата, сжатие, кэширование, отображение и доставку выбранным адресатам, участникам сообществ и техническим компонентам Сервиса.",
            en: "All rights to your messages, photos, videos, round video notes, voice messages, audio files, documents, stories, polls, captions, profile elements (avatar, banner, bio, music, emoji status) and other content remain with you or the respective rights holders. By submitting or sending content through the Service, you grant the operator a limited permission to store, transmit, encrypt or decrypt within the selected chat mode, transcode, cache, display and deliver that content to your chosen recipients, communities and technical components of the Service.",
          },
          {
            ru: "Вы подтверждаете, что обладаете необходимыми правами и согласиями для публикации и отправки каждого материала, включая изображения и записи с участием других людей, а также аудиозаписи, используемые в профиле. Eclipse предоставляет личные чаты, «Избранное», секретные чаты с таймерами удаления, группы, каналы (включая настраиваемые параметры отображения сообщества и счётчиков), папки чатов, черновики, реакции, истории и опросы (с одиночным или множественным выбором, правильным ответом, правом изменения голоса и вложениями к вариантам).",
            en: "You confirm that you hold the necessary rights and consents to upload and share every item you submit, including images and recordings featuring other people and audio placed on your profile. Eclipse provides direct chats, Saved Messages, secret chats with self-destruct timers, groups, channels (including configurable community presentation and counter options), chat folders, drafts, reactions, stories and polls (with single or multiple choice, correct answers, vote-change settings and per-option media attachments).",
          },
          {
            ru: "Учитывайте, что получатели могут сохранить, переслать, скопировать, сфотографировать или записать экран с отправленными вами материалами. Публикации в открытых каналах, профилях и по пригласительным ссылкам могут распространяться за пределами Eclipse. Интерфейс позволяет выбирать между удалением сообщения или чата «только у себя» и удалением «у всех» в пределах ваших прав; в ряде случаев в интерфейсе предусмотрено короткое окно отмены удаления (около 5 секунд) до окончательного подтверждения запроса. Удаление не отзывает копии, которые получатели или сторонние боты успели сохранить ранее.",
            en: "Keep in mind that recipients can save, forward, copy, screenshot or screen-record content you send. Content published in public channels, profiles or via invite links may circulate outside Eclipse. Where permitted, the interface lets you choose between deleting a message or chat \"for me only\" and deleting it \"for everyone\"; some flows provide a brief undo window (about 5 seconds) before finalizing the deletion request. Deletion cannot revoke copies previously saved by recipients or third-party bots.",
          },
        ],
      },
      {
        title: { ru: "5. Аудио-, видеозвонки и демонстрация экрана", en: "5. Audio calls, video calls and screen sharing" },
        paragraphs: [
          {
            ru: "Сервис поддерживает личные аудио- и видеозвонки (напрямую по P2P WebRTC либо через ретрансляционные узлы TURN/SFU, если они настроены) и групповые звонки через медиасервер (SFU/LiveKit), включая демонстрацию экрана. Доступность и качество звонков зависят от конфигурации установки, прав браузера, характеристик устройства, пропускной способности сети и правил межсетевых экранов.",
            en: "The Service supports one-on-one audio and video calls (via direct P2P WebRTC or TURN/SFU relays where configured) and group calls via a media server (SFU/LiveKit), including screen sharing. Availability and quality depend on the deployment configuration, browser permissions, device capabilities, network bandwidth and firewall rules.",
          },
          {
            ru: "Запись, захват или последующее распространение аудиопотока, видеопотока или демонстрации экрана других участников без согласия, требуемого применимым законом, запрещены. Сервис не предназначен для экстренных вызовов (скорой помощи, полиции, пожарной службы или аналогичных служб).",
            en: "Recording, capturing or redistributing another participant's audio, video or screen share without consent required by applicable law is prohibited. The Service cannot be used for emergency calls (medical, police, fire or similar emergency services).",
          },
        ],
      },
      {
        title: { ru: "6. Расшифровка голосовых сообщений", en: "6. Voice message transcription" },
        paragraphs: [
          {
            ru: "Если оператор установки включил функцию распознавания речи (локальный модуль ASR), вы можете запрашивать текстовую расшифровку голосовых сообщений. Обработка выполняется автоматически и может содержать ошибки, пропуски или неточности, особенно при шуме, акценте, перекрывающейся речи или невысоком качестве записи.",
            en: "Where enabled by the deployment operator (local ASR module), you may request a text transcript of voice messages. Recognition is automated and may contain errors, omissions or inaccuracies, especially with background noise, accents, overlapping speech or low recording quality.",
          },
          {
            ru: "Функция предоставляется без гарантий доступности и точности. Не полагайтесь на расшифровку при принятии юридических, финансовых, медицинских, служебных или иных критически важных решений — всегда проверяйте исходную запись.",
            en: "Transcription is provided with no guarantee of availability or accuracy. Do not rely on transcripts for legal, financial, medical, employment or other critical decisions; always verify the original audio.",
          },
        ],
      },
      {
        title: { ru: "7. Виртуальные Луны и коллекционные подарки", en: "7. Virtual Moons and collectible gifts" },
        paragraphs: [
          {
            ru: "Луны являются внутренними нефинансовыми виртуальными единицами Сервиса, предназначенными исключительно для отправки, получения и оформления виртуальных подарков внутри Eclipse. Луны не являются денежными средствами, электронными деньгами, валютой, ценными бумагами, банковским вкладом или средством накопления, не имеют гарантированной денежной стоимости и не подлежат выводу, обмену на реальные деньги или передаче вне предусмотренных функций Сервиса.",
            en: "Moons are internal, non-monetary virtual units within the Service intended solely for sending, receiving and customizing virtual gifts inside Eclipse. Moons are not legal tender, electronic money, currency, securities, bank deposits or a store of value, carry no guaranteed monetary value, and cannot be withdrawn, redeemed for real money or transferred outside the Service's supported functions.",
          },
          {
            ru: "Покупка и пополнение Лун за реальные деньги в текущей версии Сервиса отключены до внедрения полноценной серверной проверки платежей. Любые цены в рублях или долларах, которые могут отображаться в интерфейсе пополнения, носят исключительно справочно-макетный характер: оплата не взимается, договор купли-продажи не заключается, а баланс Лун работает в режиме только для чтения (за исключением предусмотренных внутриигровых операций с подарками и официальных акций).",
            en: "Purchasing and topping up Moons for real money are currently disabled in this version of the Service until full server-side payment verification is implemented. Any prices in rubles or US dollars shown in top-up interface layouts are purely informational mockups: no charge is made, no purchase contract is formed, and the wallet remains read-only with respect to top-ups (apart from supported gift actions and official promotional grants).",
          },
          {
            ru: "Пользователи с подтверждёнными аккаунтами могут отправлять виртуальные подарки в личные чаты или сохранять их в «Избранном», скрывать или показывать подарки в профиле, закреплять до трёх подарков и при необходимости скрывать имя отправителя. Некоторые подарки выпускаются ограниченным тиражом с серверным порядковым номером и лимитом выпуска. Подходящий неулучшенный подарок можно обменять обратно на виртуальные Луны (в размере 90% от его исходной стоимости в Лунах) в течение 7 дней с момента получения; после истечения этого срока обмен недоступен.",
            en: "Users with eligible verified accounts may send virtual gifts in direct chats or to Saved Messages, show or hide gifts on their profile, pin up to three gifts and optionally hide the sender's identity. Certain gifts are issued in limited editions with a server-assigned serial number and edition cap. An eligible non-upgraded gift may be exchanged back into virtual Moons (at 90% of its original Moon price) within 7 days of receipt; after that window expires, exchange is unavailable.",
          },
          {
            ru: "Отдельные виды лимитированных подарков могут быть улучшены за фиксированное количество виртуальных Лун. При улучшении сервер равновероятно случайным образом выбирает один из предусмотренных косметических вариантов оформления данного подарка, присваивает отдельный номер улучшения и удаляет исходную подпись к подарку. Механика улучшения является исключительно косметической функцией коллекционирования: в ней отсутствуют денежные ставки, проигрыш, джекпот, коэффициенты выигрыша, перепродажа за реальные деньги и вывод средств. Улучшенный подарок не подлежит обратному обмену на Луны.",
            en: "Selected limited-edition gifts can be upgraded for a fixed amount of virtual Moons. When upgraded, the server selects one of that gift's predefined cosmetic variants uniformly at random, assigns a separate upgrade number and clears the gift's original caption. Upgrading is purely a cosmetic collectible feature: there is no wagering, no monetary loss, no jackpot, no payout odds, no real-money resale and no cash-out. Upgraded gifts cannot be exchanged back into Moons.",
          },
          {
            ru: "Оператор может проводить разовые подарочные или приветственные кампании (например, для ранее зарегистрированных подтверждённых аккаунтов, созданных до установленного серверного времени отсечки). Такие начисления носят добровольный и одноразовый характер, не подлежат передаче между аккаунтами и могут быть изменены или прекращены в любой момент. В целях безопасности, борьбы со злоупотреблениями, соблюдения закона или при обновлении каталога оператор вправе изменять параметры, цены в Лунах, лимиты или доступность подарков; архивные виды подарков по возможности сохраняются в истории операций и чеков.",
            en: "The operator may run one-time promotional or welcome gift campaigns (for example, for verified accounts registered before a server-side cutoff timestamp). Such grants are discretionary, single-use, non-transferable and may be modified or discontinued at any time. For security, anti-abuse, legal compliance or catalog maintenance, the operator may adjust virtual item parameters, Moon prices, limits or availability; retired gift kinds are preserved in operation history and receipts where feasible.",
          },
        ],
      },
      {
        title: { ru: "8. Сторонние боты, API и внешние ссылки", en: "8. Third-party bots, API and external links" },
        paragraphs: [
          {
            ru: "Eclipse поддерживает платформу ботов с доставкой обновлений через getUpdates или HTTPS webhook. Сообщения, команды, нажатия inline-кнопок, переданные файлы и необходимые метаданные чата, направленные стороннему боту, передаются его разработчику и обрабатываются в соответствии с правилами и политикой конфиденциальности этого разработчика. Подключение бота, публикация его документации или наличие токена API не делают разработчика бота частью команды Eclipse и не означают одобрения или проверки его безопасности оператором.",
            en: "Eclipse provides a bot platform delivering updates via getUpdates or HTTPS webhooks. Messages, commands, inline-button callbacks, uploaded files and relevant chat metadata sent to a third-party bot are delivered to its developer and processed under that developer's own terms and privacy policy. Connecting a bot, publishing API documentation or issuing a bot token does not make the developer part of the Eclipse team and does not imply operator endorsement or security verification.",
          },
          {
            ru: "Сообщения, профили и боты могут содержать ссылки на внешние сайты и ресурсы, не контролируемые Eclipse. Оператор не отвечает за содержимое, доступность, безопасность или политику обработки данных сторонних сайтов. Переходите по ссылкам осторожно и проверяйте домен перед вводом паролей или кодов.",
            en: "Messages, profiles and bots may contain links to external websites and resources outside Eclipse's control. The operator is not responsible for the content, availability, security or data practices of third-party sites. Open links carefully and verify the domain before entering passwords or verification codes.",
          },
        ],
        links: [
          { label: { ru: "Документация платформы ботов", en: "Bot platform documentation" }, href: `${repository}/blob/main/BOT_PLATFORM.md` },
        ],
      },
      {
        title: { ru: "9. Открытый исходный код и интеллектуальная собственность", en: "9. Open source and intellectual property" },
        paragraphs: [
          {
            ru: "Eclipse — проект с открытым исходным кодом. Собственный код проекта в публичном репозитории на GitHub распространяется на условиях лицензии GNU AGPL v3.0: его можно изучать, запускать, изменять и распространять при соблюдении требований лицензии. При предоставлении изменённой версии пользователям по сети действуют положения AGPL о предоставлении соответствующего исходного кода. Полные условия закреплены в файле LICENSE.",
            en: "Eclipse is an open-source project. Eclipse-owned code in the public GitHub repository is published under GNU AGPL v3.0: you may study, run, modify and redistribute it subject to the license. Modified versions made available to users over a network trigger AGPL obligations to offer the corresponding source code. Full terms are set out in LICENSE.",
          },
          {
            ru: "Сторонние библиотеки, шрифты, иконки, наборы эмодзи, анимации и графические ресурсы (в том числе стикеры и визуальные материалы подарков) регулируются лицензиями и правами своих правообладателей; сведения о них приводятся в THIRD_PARTY_NOTICES.md. Лицензия на исходный код не предоставляет прав на товарные знаки третьих лиц и не разрешает выдавать самостоятельную или изменённую установку за официальный сервис eclip.su. Открытость исходного кода не означает публикацию пользовательских данных, баз данных или серверных секретов.",
            en: "Third-party libraries, fonts, icons, emoji sets, animations and artwork (including stickers and gift graphics) remain subject to their respective holders' licenses and rights, as summarized in THIRD_PARTY_NOTICES.md. The source-code license does not grant rights to third-party trademarks or permit presenting a separate or modified installation as the official eclip.su service. Open-source availability does not mean publishing user data, databases or server secrets.",
          },
        ],
        links: [
          { label: { ru: "Исходный код Eclipse", en: "Eclipse source code" }, href: repository },
          { label: { ru: "Лицензия GNU AGPL v3.0", en: "GNU AGPL v3.0 license" }, href: `${repository}/blob/main/LICENSE` },
          { label: { ru: "Сторонние компоненты и ресурсы", en: "Third-party components and resources" }, href: `${repository}/blob/main/THIRD_PARTY_NOTICES.md` },
        ],
      },
      {
        title: { ru: "10. Доступность, отказ от гарантий, ответственность и изменения условий", en: "10. Availability, disclaimers, liability and changes" },
        paragraphs: [
          {
            ru: "Сервис активно развивается и предоставляется «как есть» и «по мере доступности». Возможны программные ошибки, сбои доставки, перебои в работе realtime-сервера, хранилища или звонков, изменение либо удаление отдельных функций, а также временная или постоянная потеря данных. Не используйте Сервис как единственное хранилище критически важных материалов и регулярно сохраняйте отдельные резервные копии.",
            en: "The Service is under active development and is provided \"as is\" and \"as available\". Bugs, delivery delays, outages in realtime services, storage or calls, changes to or removal of features, and temporary or permanent data loss may occur. Do not rely on the Service as the sole copy of critical information, and keep separate backups.",
          },
          {
            ru: "В максимальной степени, допускаемой применимым правом, оператор не даёт гарантий бесперебойной, безошибочной или абсолютно защищённой работы и не несёт ответственности за косвенные убытки, упущенную выгоду, потерю данных, действия других пользователей, администраторов сообществ, разработчиков ботов и внешних провайдеров. Настоящие условия не ограничивают и не отменяют обязательные права потребителей или иные права, которые не могут быть исключены соглашением сторон по применимому закону.",
            en: "To the maximum extent permitted by applicable law, the operator disclaims warranties of uninterrupted, error-free or completely secure operation and is not liable for indirect damages, lost profits, data loss, or actions of other users, community administrators, bot developers or external providers. These terms do not limit or waive mandatory consumer rights or any other rights that cannot be excluded by agreement under applicable law.",
          },
          {
            ru: "Настоящие условия могут обновляться по мере развития функциональности, инфраструктуры и требований права. Новая редакция публикуется на этой странице с датой обновления и применяется к последующему использованию Сервиса, не отменяя прав и обязательств, возникших до её вступления в силу. Если какое-либо положение будет признано недействительным, остальные положения сохраняют силу.",
            en: "These terms may be updated as features, infrastructure and legal requirements evolve. Revised editions are published on this page with an updated revision date and apply to subsequent use of the Service without affecting rights or obligations that arose earlier. If any provision is held unenforceable, the remaining provisions stay in effect.",
          },
        ],
      },
    ],
  },
  {
    title: { ru: "Политика конфиденциальности Eclipse", en: "Eclipse Privacy Policy" },
    sections: [
      {
        title: { ru: "1. Какие данные обрабатываются", en: "1. Data processed" },
        paragraphs: [
          {
            ru: "Данные аккаунта и аутентификации: адрес электронной почты (включая новый адрес при его смене), криптографический хеш пароля, служебные записи подтверждения почты и сброса пароля, параметры двухфакторной аутентификации (2FA), идентификаторы активных сессий, сведения о подтверждении входа по QR-коду, а также связи между несколькими аккаунтами (до трёх), подключёнными в одной браузерной сессии. Номер телефона для регистрации не требуется, однако вы можете самостоятельно указать его в профиле или отправить в сообщении.",
            en: "Account and authentication data: email address (including a pending new address during an email change), cryptographic password hash, email-verification and password-reset records, two-factor authentication (2FA) settings, active session identifiers, QR sign-in approval records, and links between multiple accounts (up to three) connected within one browser session. A phone number is not required to register, though you may voluntarily include one in your profile or messages.",
          },
          {
            ru: "Данные профиля и персонализации: внутренний идентификатор аккаунта, основное и дополнительные уникальные имена (@link), отображаемое имя, аватар, баннер, описание («о себе»), выбранная музыка профиля, эмодзи-статус, признаки верификации или системного аккаунта, а также настройки темы, оформления, экономии трафика и языка интерфейса.",
            en: "Profile and personalization data: internal account identifier, primary and additional usernames (@link), display name, avatar, banner, bio, selected profile music, emoji status, verification or system-account flags, and theme, appearance, data-saver and interface-language preferences.",
          },
          {
            ru: "Сообщения, сообщества, истории и опросы: текст сообщений либо зашифрованное содержимое (в зависимости от режима чата), вложения (изображения, видео, кружки, голосовые сообщения, аудиозаписи, документы), ответы и пересылки, реакции, метаданные предпросмотра, черновики (на стороне устройства), папки чатов, вручную добавленные контакты, состав участников и роли в группах и каналах, пригласительные ссылки, истории и сведения о просмотрах, опросы (вопрос, варианты, правила выбора, правильный ответ, медиавложения к вариантам и голоса пользователей, включая анонимные режимы), временные метки, статусы доставки и прочтения, а также индикаторы набора текста и записи.",
            en: "Messages, communities, stories and polls: message text or ciphertext (depending on chat mode), attachments (images, videos, round video notes, voice messages, audio files, documents), replies and forwards, reactions, preview metadata, drafts (stored client-side), chat folders, manually added contacts, group and channel membership and roles, invite links, stories and view records, polls (question, options, selection rules, correct answer, per-option media attachments and votes, including anonymous modes), timestamps, delivery and read statuses, and typing or recording indicators.",
          },
          {
            ru: "Звонки и распознавание речи: при совершении аудио-, видеозвонка или демонстрации экрана обрабатываются сведения об участниках, идентификаторы комнат и токены подключения, время начала и завершения, а также сетевые метаданные и ICE-кандидаты (включая IP-адреса при соединении через TURN/SFU). Аудио- и видеопотоки передаются для обеспечения самого звонка и по умолчанию не предназначены для архивного хранения на сервере (поведение конкретной установки зависит от её конфигурации). Если оператор включил локальную расшифровку речи и вы её запустили, аудиодорожка в формате PCM передаётся локальному обработчику на сервере установки для формирования текста.",
            en: "Calls and speech transcription: during audio calls, video calls or screen sharing, the Service processes participant identifiers, room IDs and join tokens, start and end times, and network metadata and ICE candidates (including IP addresses when relayed through TURN/SFU). Audio and video streams are routed to deliver the call and are not intended to be archived by default (behavior depends on deployment configuration). Where local speech recognition is enabled and you trigger transcription, the PCM audio is processed by a local worker on the installation's server to produce text.",
          },
          {
            ru: "Виртуальные Луны, подарки и боты: баланс Лун, журнал операций с указанием суммы, причины, времени и связанного подарка, записи об отправленных и полученных подарках, порядковые и улучшенные номера, выбранная модель улучшения, подпись (удаляется при улучшении), настройки показа, закрепления и скрытия отправителя, сведения об обмене и разовом участии в приветственной кампании. Платёжные реквизиты банковских карт не собираются и не обрабатываются, так как оплата Лун отключена. Для ботов хранятся токен бота, настройки webhook, секретный заголовок, загруженные ботом файлы и временная очередь событий (в пределах документированного окна, до 7 дней для getUpdates).",
            en: "Virtual Moons, gifts and bots: Moon balance, operation ledger entries (amount, reason, timestamp and related gift reference), sent and received gift records, edition and upgrade serial numbers, selected upgrade variant, gift caption (cleared upon upgrade), visibility, pin and sender-hiding flags, exchange records and one-time welcome-campaign claim records. Payment-card or banking details are not collected or processed because Moon purchases are disabled. For bots, the Service stores bot tokens, webhook URLs, secret-token headers, bot-uploaded files and a temporary update queue (up to 7 days for getUpdates as documented).",
          },
          {
            ru: "Технические и защитные данные: IP-адреса, сведения о браузере, операционной системе и устройстве (User-Agent), время создания и последней активности сессий, счётчики ограничения частоты запросов (rate limits), токены защиты от подделки запросов (CSRF), журналы ошибок и диагностические события. Не следует предполагать, что IP-адреса никогда не сохраняются.",
            en: "Technical and security data: IP addresses, browser, operating-system and device information (User-Agent), session creation and activity timestamps, rate-limit counters, cross-site request forgery (CSRF) tokens, error logs and diagnostic events. Do not assume IP addresses are never stored.",
          },
        ],
      },
      {
        title: { ru: "2. Цели и основания обработки", en: "2. Purposes and bases of processing" },
        paragraphs: [
          {
            ru: "Перечисленные данные обрабатываются для предоставления функций мессенджера (регистрации, синхронизации сессий, доставки переписки и вложений, работы сообществ, историй, опросов, звонков, профилей, расшифровки речи, ботов и виртуальных подарков), поддержания целостности баланса и истории операций, защиты аккаунтов и инфраструктуры от взлома, спама и злоупотреблений, диагностики сбоев и улучшения стабильности Сервиса.",
            en: "These data are processed to provide messenger functionality (registration, session synchronization, delivery of messages and attachments, communities, stories, polls, calls, profiles, speech transcription, bots and virtual gifts), maintain the integrity of the Moon and gift ledger, protect accounts and infrastructure from compromise, spam and abuse, diagnose failures and improve Service reliability.",
          },
          {
            ru: "В случаях, когда это предусмотрено применимым законодательством, обработка также может осуществляться для исполнения заключённого соглашения (настоящих условий), соблюдения законных обязанностей либо защиты законных прав и безопасности оператора, пользователей и третьих лиц.",
            en: "Where applicable under governing law, processing may also be carried out to perform the agreement formed by these terms, comply with legal obligations, or protect the legitimate rights and safety of the operator, users and third parties.",
          },
        ],
      },
      {
        title: { ru: "3. Шифрование, настройки приватности и ограничения защиты", en: "3. Encryption, privacy settings and security limitations" },
        paragraphs: [
          {
            ru: "В Eclipse применяются клиентское шифрование сообщений (включая аутентифицированный режим E2EE v3 и проверку/доверие к ключам подписи собеседников там, где это поддерживается), серверное шифрование хранимых данных и ключевых записей, защищённое соединение HTTPS/WSS и механизмы резервного копирования и восстановления ключей. Обычные личные чаты, секретные чаты, группы, каналы, «Избранное» и диалоги с ботами имеют разные режимы обработки и разный уровень конфиденциальности.",
            en: "Eclipse uses client-side message encryption (including authenticated E2EE v3 and peer signing-key trust verification where supported), server-side encryption of stored data and key records, HTTPS/WSS transport security, and key backup and recovery mechanisms. Ordinary direct chats, secret chats, groups, channels, Saved Messages and bot dialogs have different processing modes and confidentiality properties.",
          },
          {
            ru: "Текущая реализация включает серверное хранение и восстановление резервных копий приватных ключей, обёрнутых с использованием серверных секретов. Поэтому Eclipse нельзя описывать как полностью zero-knowledge систему, в которой сервер технически никогда не способен получить доступ к ключам или расшифровать данные. Кроме того, профили, уникальные имена, метаданные соединений, журналы подарков и Лун, опросы, часть вложений, параметры сообществ и сообщения для ботов не защищены сквозным шифрованием одинаковым образом.",
            en: "The current implementation includes server-side storage and recovery of private-key backups wrapped using server-held secrets. Eclipse therefore cannot be described as a strictly zero-knowledge system in which the server can technically never access keys or decrypt data. In addition, profiles, usernames, connection metadata, gift and Moon ledgers, polls, certain attachments, community settings and messages sent to bots are not uniformly protected by end-to-end encryption.",
          },
          {
            ru: "Настройки приватности позволяют ограничивать видимость профиля, поиск аккаунта, сетевую активность, доступные способы связи и звонков, отображение новых подарков в профиле и раскрытие имени отправителя подарка. Эти настройки не обеспечивают абсолютной анонимности. Имя и уникальное имя меняются пользователем вручную; автоматическая смена никнейма не предоставляется. Шифрование не защищает от доступа к разблокированному или заражённому устройству, вредоносных расширений браузера, снимков экрана и сохранения материалов получателем. Открытый исходный код сам по себе не является независимым аудитом безопасности.",
            en: "Privacy settings let you control profile visibility, searchability, online-activity indicators, who can message or call you, whether new gifts appear on your profile and whether gift sender identity is hidden. These controls do not guarantee complete anonymity. Display names and usernames are changed manually; automatic nickname rotation is not provided. Encryption does not protect against an unlocked or compromised device, malicious browser extensions, screenshots or recipients saving content. Open-source code is not itself an independent security audit.",
          },
        ],
      },
      {
        title: { ru: "4. Хранение, удаление и очистка", en: "4. Retention, deletion and cleanup" },
        paragraphs: [
          {
            ru: "Сообщения, вложения, записи профилей и сообществ хранятся на сервере для обеспечения истории переписки и синхронизации между сессиями. Скрытие сообщения или чата «только у себя» создаёт запись скрытия для вашего аккаунта и убирает контент из вашей выдачи; содержимое сообщения и связанные файлы удаляются из базы данных и хранилища по правилам очистки, когда не остаётся ни одного участника, имеющего право видеть запись. Удаление «у всех» запускает удаление для участников в пределах ваших прав.",
            en: "Messages, attachments, profile records and community data are retained on the server to maintain conversation history and synchronize sessions. Deleting a message or chat \"for me only\" creates a hide record for your account and removes it from your view; underlying message bodies and associated media are deleted by the cleanup pipeline once no participant remains eligible to view the entry. Deleting \"for everyone\" removes the message or chat for participants within your permissions.",
          },
          {
            ru: "В интерфейсе для отдельных действий удаления может использоваться короткая задержка отмены (около 5 секунд) до отправки или окончательного выполнения запроса. Таймеры самоуничтожения в секретных чатах инициируют удаление данных на серверах Eclipse; фоновая очистка базы данных и объектного хранилища может занимать некоторое время. Удаление не отзывает копии, уже сохранённые получателями, пересланные в другие чаты или переданные разработчикам ботов.",
            en: "Certain deletion actions in the interface may apply a brief undo delay (around 5 seconds) before finalizing the request. Self-destruct timers in secret chats trigger removal of data from Eclipse servers; background database and object-storage cleanup may take time. Deletion cannot revoke copies previously saved by recipients, forwarded elsewhere or delivered to bot developers.",
          },
          {
            ru: "Журнал операций с Лунами и подарками, антиабьюз-счётчики, записи об одноразовых акциях, диагностические логи и данные, которые необходимо сохранять по применимому праву, могут храниться дольше отдельных сообщений для обеспечения целостности учёта и безопасности. Если оператор использует резервные копии инфраструктуры, удалённые данные могут оставаться в них до плановой ротации или перезаписи. Очистка кэша браузера не удаляет ваш аккаунт и не стирает серверную историю.",
            en: "Moon and gift ledger entries, anti-abuse counters, one-time campaign claim records, diagnostic logs and data required by applicable law may be retained longer than individual messages to preserve accounting integrity and security. If the operator keeps infrastructure backups, deleted data may remain in them until scheduled rotation or overwrite. Clearing your browser cache does not delete your account or erase server-side history.",
          },
        ],
      },
      {
        title: { ru: "5. Cookies и локальные данные на устройстве", en: "5. Cookies and local device storage" },
        paragraphs: [
          {
            ru: "Сервис использует файлы cookies для авторизации и поддержания сессий (включая переключение до трёх аккаунтов), защиты запросов от CSRF-атак и сохранения выбранного языка. Локальные хранилища браузера (localStorage, IndexedDB, Cache API и аналогичные механизмы) применяются для настроек интерфейса и экономии трафика, черновиков сообщений, очереди неотправленных сообщений, кэша чатов и медиафайлов, а также клиентского ключевого материала.",
            en: "The Service uses cookies for authentication and session management (including switching across up to three accounts), CSRF request protection and language preference. Browser storage mechanisms (localStorage, IndexedDB, Cache API and similar APIs) are used for UI and data-saver settings, message drafts, offline/failed-message queues, chat and media caches, and client-side key material.",
          },
          {
            ru: "Не все записи в локальном хранилище браузера имеют дополнительный слой шифрования сверх стандартной изоляции домена в браузере. Если вы пользуетесь общим или чужим устройством, выходите из всех подключённых аккаунтов и при необходимости очищайте данные сайта; учитывайте, что это может удалить локальные черновики, кэш и несохранённые локальные ключи.",
            en: "Not all records in browser storage carry an extra encryption layer beyond standard browser origin isolation. When using a shared or public device, sign out of every connected account and clear site data as needed; doing so may remove local drafts, caches and unsaved local keys.",
          },
        ],
      },
      {
        title: { ru: "6. Получатели данных, инфраструктура и передача", en: "6. Data recipients, infrastructure and transfers" },
        paragraphs: [
          {
            ru: "Выбранные вами материалы и события передаются указанным адресатам и участникам соответствующих чатов, групп и каналов (в пределах настроек приватности), а при взаимодействии с ботами — их разработчикам. Информация публичного профиля и открытых каналов может быть доступна любому пользователю Сервиса или в сети Интернет.",
            en: "Content and events you choose to send are delivered to the designated recipients and participants of the corresponding chats, groups and channels (within privacy settings), and to bot developers when you interact with bots. Public profiles and open channels may be accessible to any Service user or on the public web.",
          },
          {
            ru: "В зависимости от конфигурации конкретной установки для работы Сервиса задействуются хостинг и серверная инфраструктура, СУБД PostgreSQL, кэш и хранилище ограничений Redis, S3-совместимое объектное хранилище (например, MinIO или облачный S3), почтовый сервис (SMTP или почтовый провайдер) для отправки кодов и уведомлений, собственный realtime-сервис на Rust, системные службы доставки push-уведомлений браузеров (Web Push), инфраструктура звонков WebRTC/STUN/TURN/SFU (например, coturn и LiveKit), а также средства защиты от автоматизированных запросов и доставки ресурсов.",
            en: "Depending on deployment configuration, operation of the Service relies on hosting infrastructure, PostgreSQL, Redis for caching and rate limiting, S3-compatible object storage (such as MinIO or cloud S3), email/SMTP delivery for verification codes and notices, the Eclipse Rust realtime service, browser Web Push delivery services, WebRTC/STUN/TURN/SFU call infrastructure (such as coturn and LiveKit), and automated-abuse protection and resource-delivery services.",
          },
          {
            ru: "Если включены push-уведомления с предпросмотром, поставщики доставки уведомлений браузеров и операционных систем могут обрабатывать содержимое и метаданные уведомлений по собственным политикам. Состав внешних провайдеров и страны обработки зависят от конкретного развёртывания, поэтому возможна трансграничная обработка данных. Раскрытие сведений государственным органам или третьим лицам возможно при наличии применимой законной обязанности либо в объёме, необходимом для защиты инфраструктуры, пользователей и прав людей; техническая невозможность раскрытия при любых обстоятельствах не обещается.",
            en: "When push notifications with previews are enabled, browser and OS push-delivery providers may process notification payloads and metadata under their own policies. Specific external providers and processing countries depend on the deployment, so cross-border processing may occur. Data may be disclosed to authorities or third parties where required by applicable law or as necessary to protect infrastructure, users or legal rights; technical impossibility of disclosure under all circumstances is not promised.",
          },
        ],
      },
      {
        title: { ru: "7. Несовершеннолетние пользователи", en: "7. Minors" },
        paragraphs: [
          {
            ru: "Сервис не предназначен для самостоятельного использования лицами младше минимального возраста, установленного применимым к ним законодательством для регистрации в онлайн-сервисах или дачи согласия на обработку персональных данных, без согласия родителя или законного представителя. Если оператору станет известно о неправомерной обработке данных несовершеннолетнего без требуемого согласия, меры по ограничению или удалению принимаются в соответствии с применимым правом.",
            en: "The Service is not intended for independent use by individuals below the minimum age required under applicable law to register for online services or consent to personal-data processing without parental or legal-guardian consent. Where an operator becomes aware of unlawful processing of a minor's data without required consent, steps to restrict or delete such data will be taken in accordance with applicable law.",
          },
        ],
      },
      {
        title: { ru: "8. Ваши права и управление данными", en: "8. Your rights and data controls" },
        paragraphs: [
          {
            ru: "В интерфейсе Eclipse доступны самостоятельные средства управления: редактирование профиля, отображаемого и уникальных имён, смена почты, настройка приватности, подключение и выход из аккаунтов, просмотр и завершение активных сессий, включение режима экономии трафика, очистка локального кэша, управление отображением и закреплением подарков, а также удаление сообщений и чатов в пределах предоставленных прав.",
            en: "Eclipse provides self-service controls to edit your profile, display name and usernames, change your email address, configure privacy settings, manage connected accounts, review and terminate active sessions, enable data saver, clear local caches, manage displayed and pinned gifts, and delete messages and chats within your permissions.",
          },
          {
            ru: "Иные права субъекта персональных данных, предусмотренные применимым законодательством (включая доступ к данным, уточнение, исправление, удаление, ограничение обработки, возражение против обработки или переносимость данных, когда они применимы), настоящей политикой не ограничиваются и действуют в объёме, установленном законом.",
            en: "Other data-subject rights granted by applicable law (including access, rectification, erasure, restriction of processing, objection or data portability where applicable) are not limited by this policy and apply to the extent provided by law.",
          },
        ],
      },
      {
        title: { ru: "9. Изменения политики и каналы связи", en: "9. Policy updates and contact channels" },
        paragraphs: [
          {
            ru: "Настоящая политика может обновляться при изменении архитектуры, функций, состава провайдеров или требований законодательства. Актуальная редакция всегда публикуется на этой странице с датой обновления. Для самостоятельных и сторонних установок обращайтесь непосредственно к их оператору.",
            en: "This policy may be updated as the architecture, features, providers or legal requirements change. The current edition is always published on this page with its revision date. For self-hosted or third-party installations, contact their respective operator directly.",
          },
          {
            ru: "Отдельный публичный адрес оператора для личных обращений по персональным данным в настоящий момент не опубликован. GitHub Issues предназначены исключительно для общих вопросов и ошибок проекта: не публикуйте там адрес электронной почты аккаунта, переписку, пароли, токены, скриншоты личных данных или иные конфиденциальные сведения. Об уязвимостях безопасности сообщайте через закрытую форму GitHub, если она доступна, либо в порядке, описанном в SECURITY.md.",
            en: "A separate public operator contact for private personal-data enquiries is not currently published. GitHub Issues are strictly for general project questions and bug reports: never post your account email address, conversations, passwords, tokens, screenshots containing personal data or other confidential information there. Report security vulnerabilities via GitHub's private advisory form if available, or as described in SECURITY.md.",
          },
        ],
        links: [
          { label: { ru: "Общие вопросы о проекте", en: "General project questions" }, href: `${repository}/issues` },
          { label: { ru: "Как сообщить об уязвимости", en: "Reporting a vulnerability" }, href: `${repository}/blob/main/SECURITY.md` },
        ],
      },
    ],
  },
];
