// What friends read under a player's name on Steam, in every language the game is printed in. Steam
// fills in the blanks itself, so these never go through the game. (Drafts, like the rest: see docs/steam/languages.)
/** Our name for a language, and the ones Steam gives it. English is what Steam falls back on. */
export const STEAM = { en: ["english"], de: ["german"], es: ["spanish", "latam"], fr: ["french"], pl: ["polish"], "pt-BR": ["brazilian"], tr: ["turkish"], ru: ["russian"], ja: ["japanese"], ko: ["koreana"], "zh-Hans": ["schinese"] };
const E = "{#Event_%event%}";
/** menus, a party, the Games, the Rival Tour, the circuit */
export const PRESENCE = {
    en: ["Choosing an event", `${E}, %players% on the sofa`, `Summer Games, event %n% of %of%: ${E}`, `Rival Tour, against %rival%: ${E}`, `Sunset Circuit: ${E}`],
    de: ["Sucht eine Disziplin aus", `${E}, %players% auf dem Sofa`, `Sommerspiele, Disziplin %n% von %of%: ${E}`, `Rivalentour gegen %rival%: ${E}`, `Abendrunde: ${E}`],
    es: ["Elige prueba", `${E}, %players% en el sofá`, `Juegos de Verano, prueba %n% de %of%: ${E}`, `Gira de rivales, contra %rival%: ${E}`, `Circuito del ocaso: ${E}`],
    fr: ["Choisit une épreuve", `${E}, à %players% sur le canapé`, `Jeux d’été, épreuve %n% sur %of% : ${E}`, `Tournée des rivaux, contre %rival% : ${E}`, `Circuit du couchant : ${E}`],
    pl: ["Wybiera konkurencję", `${E}, na kanapie: %players%`, `Letnie Igrzyska, konkurencja %n% z %of%: ${E}`, `Trasa rywali, przeciwnik: %rival%. ${E}`, `Runda o zachodzie: ${E}`],
    "pt-BR": ["Escolhendo uma prova", `${E}, %players% no sofá`, `Jogos de Verão, prova %n% de %of%: ${E}`, `Turnê dos rivais, contra %rival%: ${E}`, `Circuito do pôr do sol: ${E}`],
    tr: ["Yarış seçiyor", `${E}, kanepede %players% kişi`, `Yaz Oyunları, yarış %n%/%of%: ${E}`, `Rakip Turnesi, rakip %rival%: ${E}`, `Gün Batımı Turu: ${E}`],
    ru: ["Выбирает вид", `${E}, на диване: %players%`, `Летние игры, вид %n% из %of%: ${E}`, `Турне соперников, соперник: %rival%. ${E}`, `Закатный круг: ${E}`],
    ja: ["種目を選んでいます", `${E}、ソファに%players%人`, `サマーゲームズ 第%n%種目／全%of%：${E}`, `ライバルツアー %rival%戦：${E}`, `サンセットサーキット：${E}`],
    ko: ["종목 고르는 중", `${E}, 소파에 %players%명`, `여름 대회 %of%종목 중 %n%번째: ${E}`, `라이벌 투어, 상대 %rival%: ${E}`, `선셋 서킷: ${E}`],
    "zh-Hans": ["正在挑选项目", `${E}，沙发上%players%人`, `夏日运动会 第%n%项，共%of%项：${E}`, `对手巡回赛，对阵%rival%：${E}`, `落日巡回：${E}`],
};
