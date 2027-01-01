"use strict";

/**
 * What people talk about in the Discord's channels. One entry is one subject:
 *
 *   open: ways to begin (one of them is said)
 *   talk: how others go on, each a short talk of two to four posts: ["b: text", "a: text", ...]; a began, b and c join in
 *   you:  what you can answer, turn by turn. A turn is a list of [what you say, what comes back]; the next turn fits every
 *         answer of the one before. The last turn's answers say goodbye: after them nothing can be answered any more.
 *
 * ch: where it fits (g: big server, t: a cup's server, r: the RLCS server). near: whoever joins plays in the same rank.
 * mood: which reactions fit. {rank}, {mmr}, {region}, {n}: of the one who speaks; {a}, {b}, {c}: names.
 * English, as everybody writes there. Nothing in here is about a real person, and nobody sells anything.
 * Shared by the main process, Node (tests) and the window (ctx.roadTalks).
 */

const s = (id, ch, mood, open, talk, you, more = {}) => ({ id, ch, mood, open, talk, you, ...more });

const TALKS = [
  s("loss", "g", "sad",
    ["lost {n} in a row in {rank} im going to bed", "{n} game lose streak and its not even 9pm", "why do i always queue one more after a loss", "down 80 mmr today dont talk to me", "every 50/50 went their way today, all of them", "my win rate today starts with a 2", "every game goes to overtime and every overtime goes to them"],
    [["b: thats the sign to stop bro", "a: one more then bed"], ["b: same here, {rank} is cursed tonight", "c: its always fridays"], ["b: freeplay for 10 min helps me"]],
    [
      [["happens to all of us, take a break", "yeah should have stopped two games ago. you stop after losses or keep going?"], ["what went wrong, you or the mates?", "honestly me. kept diving for balls i had no chance on. do you ever stop when that starts?"]],
      [["two losses and im out, that rule saved me", "thats smart. bet you never stick to it tho"], ["never, i chase it every time", "haha ok so we have the same problem"]],
      [["only on good days lol", "fair. im at 48 percent win rate this week, its just been rough"], ["depends how tilted i am", "my sister can hear how tilted i am. so can the neighbours"]],
      [["play some 1v1 to cool down", "1v1 to cool down is the worst idea ive heard today and i love it"], ["go again tomorrow, mmr comes back", "yeah it always does. thanks man"]],
      [["good luck tomorrow", "ty, off to bed. gn"], ["let me know how it goes", "will do. im out for today, cya"]],
    ], { near: 1 }),
  s("climb", "g", "win",
    ["just hit {rank} again lets gooo", "won {n} straight, never felt this clean", "{rank} finally, took me all week", "ok who turned my brain on today", "finally out of elo hell i think", "new peak tonight, im not even tilted for once", "somebody take a picture, i won {n} games and lost none"],
    [["b: gz man", "a: ty ty"], ["b: dont queue again, save it", "a: too late im in queue"], ["b: w", "c: now stay there lol"]],
    [
      [["gg, what changed?", "slept 8 hours once. thats it, thats the secret"], ["solo or with a mate?", "all solo, thats why im so happy about it"]],
      [["sleep is the real coach", "no cap. also stopped going for every ball"], ["thats impressive, solo is rough", "got lucky with mates too, one guy never missed a save"]],
      [["you pushing higher or stopping here?", "pushing. {region} servers are quiet at night so now is the time"], ["careful, the drop comes fast", "dont say it out loud man"]],
      [["you got this", "appreciate it. next goal is one more division"], ["screenshot it in case", "already did haha, its my wallpaper"]],
      [["gl with it", "ty! queue popped, gotta go"], ["see you up there", "see you there, peace"]],
    ]),
  s("mates", "g", "sad",
    ["my mate left at 1-0 down. ONE goal", "random just said gg after the first kickoff", "had a guy afk in the corner for the whole match", "both mates in the same ball again and again", "solo q mates today are something else", "mate rotated into our own goal and stayed there", "why is there always one person who goes for the same boost as me"],
    [["b: the ff vote at 0-1 is my favourite", "a: at least vote man"], ["b: lmaoo after the kickoff??", "a: first touch of the game"], ["b: get a duo, solo q is not worth it"]],
    [
      [["did you still win?", "no. lost 2-1 in a 2v3, was so close"], ["people need thicker skin", "fr its a 5 minute game, just play it"]],
      [["close with one less is a win in my book", "my stats page does not agree sadly"], ["id rather play 2v3 than with that", "honestly same. quieter too"]],
      [["do you queue alone every time?", "mostly. my duo works late shifts now"], ["you should look for somebody in #lft", "tried once, he had his mic next to a fan"]],
      [["try again, there are good ones", "ok ok one more try tonight"], ["a fan haha thats brutal", "sounded like a helicopter, we still won though"]],
      [["hope you find somebody", "ty man, heading back in"], ["gl in the next one", "you too, later"]],
    ]),
  s("car", "g", "chill",
    ["octane or fennec, go", "switched to dominus for a week and i cant go back", "is it me or does every car feel like octane after 10 games", "trying the batmobile hitbox again dont judge me", "fennec just looks bigger i dont care what the numbers say", "bought a new car in the shop and now i play worse with style", "breakout gang, all four of us"],
    [["b: octane, its not even close", "c: fennec and its not even close"], ["b: same hitbox btw", "a: dont ruin it for me"], ["b: dominus gang", "a: finally someone"]],
    [
      [["octane since day one", "boring but correct. never tried another one?"], ["fennec looks cleaner", "right? the back wheels alone make it worth it"], ["dominus for flicks", "the flicks are unreal, the 50s are a problem though"]],
      [["every car for a week, always came back", "thats what everybody says in the end lol"], ["i play what looks good", "honest answer. half of playing well is feeling good in the car"]],
      [["what about your decal?", "plain black, no decal. looks like a rental"], ["do you change settings with the car?", "only the angle a bit. felt weird for a day then fine"]],
      [["rental car meta", "all i need is the rental insurance for my defence"], ["one week is not enough to judge it", "true, ill give it a month then"]],
      [["have fun testing", "will do, off to freeplay"], ["tell us what you end up with", "deal. cya"]],
    ]),
  s("cam", "g", "chill",
    ["what fov are you all on", "changed my camera distance by 10 and now i cant save anything", "camera shake off gang where you at", "why is my camera stiffness 0, have i played like this for 3 years", "somebody send me camera settings mine feel off", "my friend plays with ball cam off and i cant look at it", "turned the camera angle down and the whole game looks different"],
    [["b: 110 like everybody", "a: everybody is right then"], ["b: change it back", "a: i forgot what it was"], ["b: give it a week before you judge it"]],
    [
      [["110, 270, 110, done", "thats what i had before i touched it lol"], ["it always feels off for three days", "three days of looking silly then, ok"]],
      [["write the old ones down next time", "learned that one the hard way"], ["what made you change it?", "saw a clip and thought the settings were the reason it looked good"]],
      [["it was never the settings", "i know. i always know. still change them every month"], ["same with my sens", "dont get me started on sens, i lost a whole season to it"]],
      [["stick with one for a month", "ok a month starting today. hold me to it"], ["just play, you forget about it", "true, after five games i never notice"]],
      [["ill check in a month", "haha please dont. cya"], ["gl with the saves", "need it. im off, cheers"]],
    ]),
  s("pad", "g", "sad",
    ["stick drift came back, goodbye rank", "new controller arrived and i play like a bronze", "my r2 is getting stuck, no boost for me i guess", "how long do your controllers last, mine is done after 8 months", "opened my controller to clean it and now there is a screw left", "do you all use claw grip or is that only for people with long fingers", "battery died in overtime, guess the result"],
    [["b: deadzone up and pray", "a: its at 0.3 already"], ["b: one screw is normal dw"], ["b: 8 months is good honestly", "c: mine made it 3 years, never thrown it"]],
    [
      [["how bad is it?", "i drive left without touching anything. kickoffs are fun"], ["which one do you use?", "standard ps one, never got used to anything else"]],
      [["turn the deadzone up until you can fix it", "did that, now air rolls feel like a truck"], ["clean it first, sometimes its only dust", "good point, i saw a video on that. scared to break it"]],
      [["cant be worse than now", "haha thats one way to see it"], ["take a photo before you open it", "ok thats smart, last time i forgot where a spring goes"]],
      [["and if it breaks you learned something", "expensive lesson but ok"], ["borrow one meanwhile", "my brother has one. it smells like chips but it works"]],
      [["good luck with the repair", "ty, pray for me. getting the screwdriver"], ["chips controller arc", "its real. ok im off, later"]],
    ]),
  s("mech", "g", "hype",
    ["hit my first double reset in ranked, in an actual game", "3 months of flip resets in freeplay and zero in ranked", "finally landed a ceiling pinch and nobody saved the replay", "is it normal that my air dribbles only work on the left wall", "i can musty now. can i stop a slow roller though? no", "half flip works every time except when somebody is behind me", "practised redirects for an hour, the ball and i are not friends"],
    [["b: clip or it didnt happen", "a: i forgot to save it im so sad"], ["b: left wall gang", "c: right wall people are a myth"], ["b: defence wins more, sadly"]],
    [
      [["clip?", "nope. hit share on the wrong game, i have 30 seconds of a menu"], ["how long did it take you to learn?", "about 200 hours of freeplay. my duo thinks i have a second family"]],
      [["you have to do it again then", "thats the plan, it takes another three months"], ["and did it win you games?", "no lol. it wins me compliments"]],
      [["compliments are worth more than mmr", "tell that to my rank"], ["what do you practise next?", "recoveries. boring but thats where i lose the ball"]],
      [["recoveries are underrated", "right, nobody puts them in a montage though"], ["mix it, ten minutes each", "ten minutes each could actually work for me"]],
      [["keep at it", "will do, back to freeplay"], ["next time press save", "next time my whole room will press save. cya"]],
    ]),
  s("ones", "g", "sad",
    ["1s is the most honest mode and i hate it", "play 1v1 they said, you will improve they said", "lost a 1v1 after being up 5-1", "1v1 at night hits different, and by different i mean bad", "nobody in 1s takes kickoff seriously until you win three", "lost 1s to somebody who never left the ground", "found out i cant defend in 1s, thats a fun discovery"],
    [["b: 5-1?? how", "a: i dont want to talk about it"], ["b: you do improve tho", "a: my mood does not"], ["b: 1s is 90 percent boost control"]],
    [
      [["it does make you better though", "i know. like vegetables"], ["how do you lose a lead like that?", "got greedy, wanted a pretty goal at 5-1. punished five times"]],
      [["what do you struggle with most?", "the patience. i go at every ball like its the last one"], ["been there, shadow defence saved me", "i keep hearing shadow defence. mine is just driving next to them politely"]],
      [["politely haha", "sir may i have the ball please"], ["take the middle boost first, think later", "ok thats actually a good rule, ill write it on a note"]],
      [["three games a day, no more", "three is healthy, yesterday was nineteen"], ["watch one replay of a loss", "fine. the 5-1. ill need snacks"]],
      [["gl out there", "ty, going in again. alone. as always"], ["you survive it", "barely. see ya"]],
    ]),
  s("ping", "g", "sad",
    ["anyone else lagging on {region} servers", "ping jumps from 30 to 200 every time somebody microwaves something", "server just froze in overtime im done", "why do i get a server on the other side of the planet", "packet loss icon is my new friend", "my game runs at 300 fps and my internet at 3", "somebody in this house is streaming a movie in 4k and i can feel it"],
    [["b: fine here", "a: then its my wifi again"], ["b: restart the router", "a: did that, now its slower"], ["b: yeah {region} is rough right now", "c: same, had it twice today"]],
    [
      [["its fine for me right now", "great, so its my house"], ["had it too this evening", "ok so im not crazy. good"]],
      [["cable instead of wifi fixed it for me", "the router is two floors down. i would need a very long cable"], ["turn off the other regions in the queue", "wait you can do that? i had all of them on"]],
      [["30 metres cost nothing", "my dad will trip over it on day one, guaranteed"], ["yes, only the closest two", "that explains so many of my evenings"]],
      [["worth it for the saves", "putting it on the list"], ["tell me if it helps", "trying it right now, one moment"]],
      [["good luck", "ty. if i vanish its the microwave"], ["fingers crossed", "28 ping. im free. thanks man, back to it"]],
    ]),
  s("demo", "g", "funny",
    ["got demoed {n} times in one match, by the same guy", "demos are a strategy and i will die on that hill", "he waited in my goal for 20 seconds just to bump me", "is there a word for when you jump over a demo and land on the second one", "opponent typed sorry after every demo. there were six", "got a demo and a goal in the same second, peak of my career", "what do you do when they come for you every kickoff"],
    [["b: respect the grind", "a: not today"], ["b: polite criminal", "c: canadian demo player"], ["b: jump earlier", "a: i was in the air already"]],
    [
      [["you have to respect it", "i do, from the respawn screen"], ["i always look for the demo", "so it was you. it was you the whole time"]],
      [["look behind you more often", "i look behind me and then i miss the ball in front of me"], ["it works, thats the problem", "it does. free goal every time i turn my back"]],
      [["swivel the camera, costs nothing", "my thumb has exactly one job and its already bad at it"], ["do it back to them", "tried. missed by a mile, conceded an open net"]],
      [["practice makes perfect", "bumper training arc begins tonight"], ["haha worth it", "it was, i felt alive for two seconds"]],
      [["watch your back", "always. well, from now on. bye"], ["see you in my lobby", "i will hear you coming. later"]],
    ]),
  s("kick", "g", "chill",
    ["what do you all do on kickoff, mine is a coin flip", "lost {n} kickoffs in a row, that has to be a record", "speed flip kickoff only works when nobody watches", "why does the ball always go over me and never over them", "fake kickoff worked three times, got punished the fourth", "cheated up on kickoff and the ball went to the one place i left", "we both said i got kickoff and nobody went"],
    [["b: just dont panic flip", "a: too late"], ["b: fourth time is on you", "a: fair"], ["b: get the 50 dead, thats enough"]],
    [
      [["dead ball in the middle, thats all i want", "i want that too, the ball wants something else"], ["speed flip, every time", "on a good day yes. on a bad one i hit the wall"]],
      [["who goes, you or the mate?", "left goes. except when right also goes. so both"], ["training pack for it helped me a lot", "i did twenty minutes and then forgot it in the next game"]],
      [["write it in chat before the match", "writing is the easy part, reading is where it fails"], ["five minutes a day beats an hour once", "ok thats true for everything in this game"]],
      [["then you fix half of your conceded goals", "half would be nice, i would take a third"], ["it pays off after a week", "a week i can do"]],
      [["good luck with them", "ty, kicking off now actually"], ["report back", "will do. bye"]],
    ]),
  s("music", "g", "chill",
    ["what do you listen to while queueing", "playing without sound is a whole different rank", "turned the music off and heard boost for the first time in years", "my playlist is 4 songs and i play better with it", "crowd noise on or off", "the soundtrack this season is actually good", "played a whole match with my headphones not plugged in"],
    [["b: nothing, i need to hear the car behind me", "a: you can hear them??"], ["b: crowd on, makes saves feel huge"], ["b: 4 songs is a lifestyle", "a: three of them are the same song"]],
    [
      [["game sound only", "serious player. do you really hear them coming?"], ["drum and bass, loud", "perfect for kickoffs, terrible for rotations"]],
      [["you hear boost from behind, yes", "ok i need to try that, maybe thats my missing rank"], ["it keeps me awake", "same at night, otherwise i fall asleep in the back post"]],
      [["try it for five games", "five games, ok. if i win all five im never playing music again"], ["whats on your list?", "stuff my older cousin burned on a cd. its good i swear"]],
      [["a cd haha", "the car had a cd player, the memories stay"], ["music in the menu, sound in the game", "best of both, i like that"]],
      [["enjoy", "ty, putting headphones on"], ["tell me how it went", "will do, gone for now"]],
    ]),
  s("late", "g", "funny",
    ["its 2am and i have to be up at 6, one more", "told my mates last game an hour ago", "school tomorrow, rank today", "is anyone awake or is it just me and the ssls", "one more is the biggest lie in this game", "everybody left and im still in the menu thinking about one more", "told myself 11pm. it was never going to be 11pm"],
    [["b: last one fr", "a: we said that at 12"], ["b: go to sleep", "a: you too", "b: no"], ["b: im awake, sadly"]],
    [
      [["go to bed", "after this one. its a close series against myself"], ["one more with me then", "dont tempt me, i have a maths test"]],
      [["you said that an hour ago", "do you live in my walls"], ["what time do you get up?", "six. so if i sleep now its four hours. thats fine right"]],
      [["four hours is not fine", "my mum says the same thing, you two should talk"], ["you will feel it in the first lesson", "ill feel it until thursday"]],
      [["play on the weekend", "true, the rank will wait. probably"], ["set an alarm for bed next time", "an alarm for bed. that is so old and so smart"]],
      [["sleep well", "gn everybody, actually this time"], ["good luck tomorrow", "ty i need it. gn"]],
    ]),
  s("sixq", "g", "hype",
    ["6mans queue is popping today", "somebody always picks me last in 6mans and honestly fair", "6mans taught me more in a week than ranked in a year", "captain picked his friend who was offline yesterday. we lost", "a 9 minute overtime in game 5, my hands", "first 6mans win in a week, i forgot the feeling", "does anybody else get more nervous in 6mans than in cups"],
    [["b: last pick wins more often tho", "a: i choose to believe this"], ["b: 9 minutes??", "a: i need a drink of water"], ["b: comms are so much better there"]],
    [
      [["what rank are you there?", "low but climbing. everybody talks there, thats the difference"], ["i only play 6mans now", "i get it. ranked feels so quiet after it"]],
      [["comms win games", "fr. even a simple \"i got\" changes everything"], ["being picked last builds character", "i have so much character by now"]],
      [["say what you do, not what they should do", "ohh thats a good one, stealing that"], ["win two and they pick you first", "won one. they remembered my name at least"]],
      [["how often do you queue?", "two or three series a day, more and i start blaming people"], ["thats progress", "slow and steady, thats me"]],
      [["see you in a lobby", "pick me. please. ok queue is up, bye"], ["keep going", "always. later"]],
    ]),
  s("fast", "g", "hype",
    ["went out round 2 in the fastcup again", "made semis in a community cup with a guy i met an hour before", "who else is playing the cup this weekend", "our third overslept the cup. the cup was at 7pm", "cups are more fun than ranked and i lose both", "signed up for a cup at 7 and dinner is at 7", "we beat a team with matching names, felt like a final"],
    [["b: semis is big", "a: lost to the winners so im ok with it"], ["b: 7pm is crazy", "a: he had lunch at 5"], ["b: im in, team is ready", "c: need a sub?"]],
    [
      [["who beat you?", "some trio that had been playing together for a year, they didnt even talk"], ["cups beat ranked every time", "right? you remember cup games. i cant remember one ranked game from today"]],
      [["thats the level you want", "yeah i want a mate i dont have to call for"], ["do you have a fixed team?", "two of us. the third changes like the weather"]],
      [["keep the one who shows up on time", "thats the whole tryout honestly"], ["takes months to get there", "months, ok. we are in week two"]],
      [["the next cup will be better", "round 3 is the goal, then we talk"], ["play scrims before it", "we always say that and then play ranked instead"]],
      [["see you in the bracket", "hope not too early. later"], ["gl next time", "ty man, you too"]],
    ]),
  s("duo", "g", "chill",
    ["solo q or duo, whats better for climbing", "played with the same duo for two years and we never met", "my duo quit the game today, kind of weird", "me and my mate have one braincell and he has it today", "duo queue feels like cheating when you actually talk", "duo went on holiday and now i know how much he carried", "who talks more in your duo, and is it you"],
    [["b: duo and its not close", "c: solo makes you adapt tho"], ["b: thats cute ngl", "a: he lives 2000 km away"], ["b: tell him to take it to work tomorrow"]],
    [
      [["duo, if its the right one", "thats the catch. the right one is rare"], ["solo taught me more", "it does, you learn to fix everything. and to forgive"]],
      [["how did you find yours?", "random in ranked, he passed me a ball at 0:01. thats it, thats the story"], ["to forgive haha", "i forgive three people per evening"]],
      [["love stories start like that", "his girlfriend says the same thing"], ["do you two talk in game?", "about everything except the game"]],
      [["sounds like the best kind", "it is. we should climb though, one day"], ["maybe thats why it works", "probably. we never argue, we just lose"]],
      [["tell him hi", "will do! hes online, gotta go"], ["keep him", "never letting go. cya"]],
    ]),
  s("dist", "g", "shock",
    ["is {rank} the new diamond or did everybody get good", "the level in {rank} went up so much since last year", "people in {rank} read my touches before i do them", "watched a clip of myself from two years ago. same rank. way worse player", "champ used to be something", "every {rank} i meet plays like it is their last match", "im in {rank} and i still dont know what rotation is, dont tell them"],
    [["b: everybody got good", "a: rude of them"], ["b: yeah the floor moved", "c: and the ceiling too"], ["b: old clips hurt", "a: i was so confident"]],
    [
      [["everybody got better", "and i got better too, just at the same speed. so nothing happened"], ["ranks are just names", "thats what people say who are ssl or asleep"]],
      [["then you did improve", "true, im a better player standing in the same place"], ["the mechanics got crazy", "a diamond double tapped me yesterday and said calculated"]],
      [["look at old replays for motivation", "i did. i backed away from every ball. for five minutes"], ["decisions still beat mechanics", "i hope so, because decisions are all i have"]],
      [["now you know better", "now i dive at every ball instead. balance"], ["thats the better thing to have", "ill tell my scoreboard"]],
      [["keep climbing", "one division at a time. later man"], ["see you next season in the same rank", "haha i hate that its true. bye"]],
    ], { near: 1 }),
  s("replay", "g", "chill",
    ["watched my own replay and i want to apologise to everybody", "do replays help or do they only hurt", "my coach friend paused my replay after 8 seconds", "turns out im the mate i complain about", "watching replays at half speed, i still cant tell what i was doing", "saved a replay called look at this and i dont know what i wanted to show", "my replay says i was supersonic for 40 percent of it, where was i going"],
    [["b: 8 seconds is impressive", "a: kickoff"], ["b: they help if you watch losses", "a: i have plenty"], ["b: character development"]],
    [
      [["what did you see?", "me, driving in circles behind the play for five minutes"], ["it only hurts for the first week", "week one then. it hurts"]],
      [["pick one mistake and fix only that", "one? i had a list. ok one. boost. i never have any"], ["most people never do it", "so im ahead already, thats one way to feel good"]],
      [["take the small pads", "everybody says small pads. i drive between them like they are lava"], ["how many do you watch?", "one a day at dinner. my family hates it"]],
      [["you will feel it after a few days", "ok a few days of pads. deal"], ["one is enough", "good because two would ruin dinner"]],
      [["proud of you", "ty coach. going in"], ["good habit", "trying. see you around"]],
    ]),
  s("extra", "g", "funny",
    ["rumble is the real competitive mode", "hit champ in hoops and nobody cares, correct", "dropshot players are built different", "snow day at 3am is a spiritual experience", "playing extra modes for the rewards and i hate every second", "heatseeker teaches you patience or takes it away", "who queues snow day on purpose"],
    [["b: nobody cares but i respect it", "a: thats all i wanted"], ["b: the plunger decides everything"], ["b: 10 wins a level, stay strong"]],
    [
      [["which one do you like most?", "rumble. skill is when the boot hits him and not me"], ["rewards make people do sad things", "i played hoops for two hours. i dont even like basketball"]],
      [["hoops makes your aerials better", "thats the first good reason anybody gave me"], ["the spike is unfair", "the spike is a lifestyle"]],
      [["try it for touch control", "ok so its training. i feel less bad now"], ["what do you need for the last level?", "six wins. it has been six wins since monday"]],
      [["you close it today", "today. i can feel it. or the boot can"], ["bring a mate, its faster", "asked three, they all suddenly had homework"]],
      [["good luck with the wins", "thanks, queueing. snow day next, god help me"], ["worth it in the end", "its a wheel. its one wheel. later"]],
    ]),
  s("item", "g", "hype",
    ["spent more time in the garage than in matches today", "new decal new me, same rank", "white everything is still the best look", "my car looks like a pro and drives like a shopping cart", "is there a good goal explosion that isnt loud", "traded all my time for a wheel that looks the same as the old one", "how many presets do you have and how many do you use"],
    [["b: shopping cart lmao", "a: one wheel is stuck"], ["b: white octane never gets old", "c: black though"], ["b: turn the volume down and enjoy"]],
    [
      [["show the car", "picture a black octane. now make it sad"], ["garage is the best mode", "no toxic mates, no overtime, only me and the paint"]],
      [["sad octane is a vibe", "it matches how i play"], ["what are you going for?", "one colour for everything. i have been at it since november"]],
      [["since november??", "the wheels are the problem. its always the wheels"], ["simple looks best", "every time i go simple i add one thing. then another one"]],
      [["leave it for a week and look again", "thats what they say about paintings too"], ["take one thing off", "thats real fashion advice, ok"]],
      [["enjoy the garage", "always. see you in a match, maybe"], ["show us when its done", "in spring then. bye"]],
    ]),
  s("old", "g", "chill",
    ["who remembers wasteland before they fixed it", "started in season 2, still cant half flip every time", "the old main menu music lives in my head", "i miss when a simple aerial made people leave", "played since 2016 and a 12 year old just taught me to wavedash", "the first goal explosion everybody had was the best one", "remember when everybody had that one antenna"],
    [["b: the slopes man", "a: it built character"], ["b: one aerial and they wrote wow", "a: we were kings"], ["b: he was nice about it at least?", "a: very. that made it worse"]],
    [
      [["simpler times", "the ball went up and everybody waited for it to come down. beautiful"], ["since when do you play?", "way too long. i have items nobody asks about anymore"]],
      [["do you still like it?", "yes, thats the crazy part. its never the same match"], ["the young ones are so good now", "they learned to drive in here. i learned to drive in a fiat"]],
      [["a fiat haha", "it also had no boost"], ["thats why it stays fun", "true. every time i want to quit i hit one good shot"]],
      [["one good shot and im back", "its always the one shot. they planned it that way"], ["experience beats speed", "i tell myself that in the replay too"]],
      [["here is to another ten years", "haha my wrists say five. cheers man"], ["keep driving, grandpa", "off my lawn. see you"]],
    ]),
  s("warm", "g", "chill",
    ["first game of the day is always a loss, its science", "how long do you warm up, be honest", "warmed up for an hour and lost to a guy eating", "skipped the warmup, whiffed the kickoff, lesson learned", "my warmup is losing two ranked games", "won the first game today, now im scared of the rest", "training pack done, 4 out of 10, lets go ranked"],
    [["b: 10 min freeplay, 1 pack, go", "a: organised person"], ["b: eating and winning, respect"], ["b: same, the first two dont count", "c: they do count tho"]],
    [
      [["ten minutes freeplay, then go", "ten i can do. i used to do zero"], ["my first game is always bad too", "so we should queue together and both be bad"]],
      [["what do you do in freeplay?", "hit the ball hard, feel good, learn nothing"], ["then the second one is better", "the second one is when i start blaming others, so yes"]],
      [["hit it where you want it, not hard", "ok that hurts because its right"], ["start with a casual", "casual players take it more serious than ranked ones"]],
      [["ground first, then air", "ground is boring. i know, i know. ground first"], ["no stress, its only the first one", "true, one bad game is not the evening"]],
      [["go hit some balls", "on my way, ty"], ["see you in game three then", "where it finally counts. later"]],
    ]),
  s("kbm", "g", "funny",
    ["keyboard players explain yourselves", "opponent was on keyboard and air rolled like a gymnast", "tried keyboard for a day, my hands filed a complaint", "my keyboard has no w left", "pov you press shift to powerslide and windows wants to help you", "tried to play with a steering wheel for fun. it was not", "there is a keyboard player in {rank} who never misses and i want to know why"],
    [["b: its not hard", "a: liar"], ["b: sticky keys in overtime", "a: EXACTLY"], ["b: gymnast lol"]],
    [
      [["keyboard here, its fine", "how do you aim? you have four directions, mate"], ["i could never", "same, i need something to hold on to when im losing"]],
      [["you tap it, after a while you dont notice", "tap it. like a piano. an angry piano"], ["the good ones are scary", "when they start turning in the air i just watch"]],
      [["haha basically", "respect, honestly. what made you start like that?"], ["the kickoffs are so clean though", "every time! like a robot. i flip into the wall"]],
      [["had no controller back then", "thats how all the great stories start"], ["practise makes the difference", "sadly yes. there is no trick, i checked"]],
      [["now i cant change anymore", "dont. stay weird. i gotta go, cya"], ["see you on the pitch", "ill recognise you by the spins. later"]],
    ]),
  s("pet", "g", "funny",
    ["my cat sat on the controller and scored", "dog barks every time the crowd cheers, we have a problem", "lost because of a cat. not my cat. the neighbours cat", "mum vacuumed through my overtime", "my little brother pressed the power button at 0:03", "my dog learned the sound of a goal explosion and leaves the room", "grandma asked if i won. i said yes. it was not a yes"],
    [["b: sign the cat", "a: she wants a salary"], ["b: 0:03 is cold", "a: he looked me in the eyes"], ["b: vacuum always knows"]],
    [
      [["is the cat free for cups?", "only between naps. so never"], ["was it at least a close game?", "one goal up. ONE. then darkness"]],
      [["what rank is she?", "honestly? looks like a solid plat, great positioning"], ["family is the final boss", "and you cant forfeit"]],
      [["better than my last mate", "she also never types"], ["lock the door next time", "the door has no key. they know what they are doing"]],
      [["keep her hands off the chat", "she wrote ggggggg once. polite animal"], ["play with headphones and hope", "hope is my main strategy anyway"]],
      [["pet her from me", "done, she doesnt care. bye"], ["good luck in the next one", "ty, nobody is home so its my time. later"]],
    ]),
  s("smurf", "g", "sad",
    ["that was not a {rank}, that was somebodys older brother", "opponent had 40 games and hit three resets", "new account new me he says and scores seven", "why would you play down here if you can do that", "level 12 with a ceiling shot, sure", "they had matching new accounts and matching double taps", "he asked me what rank this is. that says it all"],
    [["b: report and move on", "a: i typed wow instead"], ["b: 40 games and a dream"], ["b: its boring for them too, they just dont know it"]],
    [
      [["you learn from those though", "i learned that i should have gone to bed"], ["annoying, just report it", "did. then i watched his replay twice because it was pretty"]],
      [["how bad was it?", "0-7. my mate apologised to me and it wasnt his fault"], ["at least you saw something nice", "he waved at the end. i waved back. im weak"]],
      [["0-7 happens to everybody", "ill call it a friendly"], ["manners count", "true, the nicest 0-7 of my life"]],
      [["next one will be normal", "next one i want somebody who misses"], ["what did you take from it?", "he always had boost. always. i have never had boost"]],
      [["you will get that mmr back", "slowly. ty for listening haha, bye"], ["small pads, as always", "the pads again. ok. fine. going in, cya"]],
    ], { near: 1 }),
  s("chatq", "g", "funny",
    ["what a save! what a save! what a save! my own mate", "turned quick chat off and gained 50 mmr", "somebody said nice shot and meant it, i didnt know what to do", "okay. the most dangerous word in this game", "opponent wrote gg with two minutes left and lost", "sorry! sorry! sorry! after a goal is art", "somebody thanked me for a pass today, good day"],
    [["b: okay. with a dot is a threat"], ["b: early gg always loses", "a: its the law"], ["b: team chat only and life is good"]],
    [
      [["chat off is free mmr", "i keep hearing it. but then i miss the nice ones"], ["i only say nice shot", "one of the good ones. do you mean it though?"]],
      [["there are nice ones?", "about one a week. i screenshot them"], ["when they earned it, yes", "ok then you can stay"]],
      [["one a week is not bad", "its enough to keep the chat on, so they win"], ["say it first, they say it back", "tried it. got a what a save. it was my fault though"]],
      [["leave only the team chat on", "good middle. trying that today"], ["haha then it was deserved", "deeply. it was a rolling ball"]],
      [["calculated.", "haha get out. later"], ["gl and stay nice", "always. nice shot btw. bye"]],
    ]),
  s("own", "g", "funny",
    ["scored the best goal of my life. own goal", "my clear went off the crossbar, off my mate, in", "three own goals in one match, different methods each time", "mate said unlucky after my own goal. that was kind", "backboard read so clean it went into our net", "the announcer did not even sound surprised", "we scored five goals today, two of them for us"],
    [["b: clip it anyway", "a: i clipped it. im shameless"], ["b: hat trick is a hat trick"], ["b: good mate, keep him"]],
    [
      [["please say you have the clip", "from two angles. it dips at the end, its beautiful"], ["three? how?", "a clear, a 50, and one i dont want to describe"]],
      [["post it", "my friends would print it on a shirt"], ["you have to describe it now", "the ball was rolling. slowly. i turned around and dodged"]],
      [["i would buy the shirt", "ok thats one sold"], ["oh no", "backwards. i dodged backwards. into it"]],
      [["did you still win?", "we did! so its a comedy and not a tragedy"], ["everybody has one of those", "say that to my mate, he was still laughing at the podium"]],
      [["then its a perfect story", "it really is. ok next game, normal goals only"], ["good memories", "the best ones. cya"]],
    ]),
  s("break", "g", "chill",
    ["took two weeks off and came back better, explain", "back after exams, what did i miss", "havent played in a month, be gentle", "is it normal that my hands forgot air roll", "one week of holiday and my camera feels like a stranger", "my rank waited for me. it did not get better alone", "opened the game after a long time and there are four new currencies"],
    [["b: welcome back", "c: nothing changed, people still ball chase"], ["b: breaks are op", "a: nobody tells you that"], ["b: three days and its back"]],
    [
      [["welcome back", "ty! first match was scary, second one felt like home"], ["breaks are the best training", "i came back and saw so much more space, its strange"]],
      [["how were the exams?", "done. thats the best thing i can say about them"], ["the brain sorts it while you sleep", "then i will sleep more. for science"]],
      [["now only the game counts", "exactly, three weeks of nothing but this"], ["same for me after the summer", "maybe we should all stop playing to get good"]],
      [["start slow", "casuals first, then i ruin my rank"], ["haha the final strategy", "i will write a book. chapter one: close the game"]],
      [["good to have you back", "good to be back, cheers"], ["enjoy it", "will do. queue popped, bye"]],
    ]),
  s("night", "g", "chill",
    ["what are you all playing tonight", "friday, pizza, ranked. perfect", "rain outside, freeplay inside", "weekend plan: nothing and ranked", "everybody online today or only the bots", "rainy sunday, tea and 3s", "who is free in an hour, i have to walk the dog first"],
    [["b: 2s until my duo gets hungry", "a: so 20 minutes"], ["b: pizza on the controller hand?", "a: never. left hand pizza"], ["b: im on all evening", "c: same"]],
    [
      [["2s all evening", "nice, going for anything or just for fun?"], ["pizza first", "correct order. what is on it?"]],
      [["a bit of both", "the best way. i always start with fun and end with a calculator"], ["cheese, nothing else", "respect for the classics"]],
      [["why a calculator?", "how many wins until the next division. four. its always four"], ["and you?", "tuna. i know. my mates left the call over it"]],
      [["four is one good evening", "or three bad ones. lets see"], ["tuna haha no", "everybody says that and then everybody takes a slice"]],
      [["have a good one", "you too man, enjoy the evening"], ["ok one slice", "knew it. later!"]],
    ]),
  s("tips", "g", "chill",
    ["best tip you ever got, go", "what got you out of {rank}", "somebody told me to just follow my mate and i gained a rank", "the day i stopped chasing was the day i climbed", "how do you practise reading the backboard", "what is one thing you would tell yourself from a year ago", "is it better to practise alone or play with better people"],
    [["b: dont jump if you dont have to", "a: that one hurts"], ["b: stay behind your mate, thats all"], ["b: boost under 30? go home", "c: real"]],
    [
      [["watch your mate, not the ball", "ok thats good. do you look at him before every touch?"], ["less boost, more thinking", "haha says everybody with 100 boost"]],
      [["before i jump, yes", "before i jump. thats actually simple enough for me"], ["you dont need 100 to defend", "true, i leave the net for a full pad all the time"]],
      [["it gets automatic", "give me two weeks of hitting my mate first"], ["thats when they score", "every. single. time."]],
      [["you will see it after some games", "ill focus only on that today"], ["stay one more second in the net", "one second. ok. i can do a second"]],
      [["let me know if it works", "will do coach, ty"], ["it wins games", "ill count them. thanks, back in queue"]],
    ], { near: 1 }),

  // ---- a cup's own server
  s("check", "t", "hype",
    ["check-in done, hands are cold", "is check-in the button or do i write something here", "20 minutes until round 1 and my mate is in the shower", "nervous before a cup with 60 teams, normal?", "first cup ever, what do i need to know"],
    [["b: the button, then wait", "a: ty"], ["b: shower mate is a classic", "a: he says two minutes"], ["b: totally normal", "c: still nervous after 30 of them"]],
    [
      [["good luck, first cup?", "second. the first one lasted eleven minutes"], ["warm up your hands, really", "holding a tea right now, best tip already"]],
      [["then twelve is the goal", "haha twelve it is. any advice for round one?"], ["what round do you aim for?", "round three would make me happy. four and i call my mum"]],
      [["play simple, the other side is nervous too", "never thought about it like that. they are, right?"], ["dont look at the bracket", "too late, i looked. i looked twice"]],
      [["every time", "ok. simple touches. breathe. got it"], ["one match at a time", "one at a time. ok"]],
      [["see you in round three", "deal. lobby is open, bye!"], ["you got this", "thanks man, really. going in"]],
    ]),
  s("draw", "t", "shock",
    ["our side of the bracket is a graveyard", "round 1 against the team that won last week, love it", "who does the seeding, a dice?", "bracket looks free and that scares me", "got a bye, biggest win of my career"],
    [["b: beat them first then its over", "a: easy for you to say"], ["b: free brackets are never free"], ["b: a win is a win", "a: undefeated"]],
    [
      [["somebody has to beat them", "why does it have to be me at 7pm"], ["a bye is a skill", "trained my whole life for it"]],
      [["they have everything to lose", "true. nobody expects us to even show up"], ["who is next then?", "winner of two teams i never heard of. thats either great or terrible"]],
      [["then play without fear", "no fear, lots of whiffs"], ["watch their match meanwhile", "thats smart, i was going to eat chips"]],
      [["take the first game, then they panic", "first game. all in on the first game"], ["do both", "chips and scouting, professional"]],
      [["good luck", "ty, lobby in five. bye"], ["tell us how it went", "if i write gg with no exclamation mark you know. later"]],
    ]),
  s("out", "t", "sad",
    ["out in round 1, at least its early", "lost game 3 in overtime, i need a minute", "we had a 2-0 and we lost the series", "gg to the guys who beat us, clean team", "0-2 and both games 1-0, pain"],
    [["b: unlucky, next week", "a: next week"], ["b: overtime is a coin", "a: my coin is broken"], ["b: 1-0 twice means you were there"]],
    [
      [["what happened after the lead?", "we started to defend it. with three people. in our own net"], ["close games mean you belong there", "thats what i tell them too. they want to see points"]],
      [["keep attacking, always", "i know. everybody knows it until its 2-0"], ["the points come", "slowly. we were out in round one three times, this was close at least"]],
      [["happens to good teams too", "helps a bit, thanks"], ["you see the progress", "yeah. last month those were 5-0"]],
      [["write down one thing and train it", "calling when we go. nobody called. nobody"], ["same team next week?", "same team. thats not up for discussion"]],
      [["next week you take it", "next week. gg man, see you"], ["respect", "ty. logging off, good luck to whoever is still in"]],
    ]),
  s("third", "t", "sad",
    ["our third is not answering and check-in closes in 10", "does anyone know a sub, we are two", "mate says his power is out. on cup day", "can you play with two people, asking for us", "he was online five minutes ago, where is he"],
    [["b: call him, on the phone", "a: he hates phones"], ["b: check #lft, people wait there", "a: looking"], ["b: power is always out on cup day"]],
    [
      [["did you try calling?", "three times. it rings. i can see him online on another game"], ["ask in #lft", "wrote there already, one guy answered with a question mark"]],
      [["another game?!", "farming. he is farming. literally a farming game"], ["somebody always waits there", "true, last time we found a guy who carried us"]],
      [["leave him with his tractor", "haha the tractor has better comms"], ["maybe he becomes your new third", "honestly he might. he said hello at least"]],
      [["you will find one in ten minutes", "nine. nine minutes. ok"], ["play it as a test", "good idea, nothing to lose"]],
      [["quick, good luck", "got one!! ty, bye"], ["fingers crossed", "he is in the lobby! thanks, we are off"]],
    ]),
  s("stam", "t", "sad",
    ["fourth series in a row, my eyes are square", "nobody tells you cups take five hours", "eating between games, controller is greasy", "my brain left after round 3", "best of 5 after best of 5, who thought of this"],
    [["b: water, not energy drinks", "a: too late"], ["b: towel next to the keyboard, pro tip"], ["b: that means you are winning tho", "a: true, no complaints"]],
    [
      [["long day means good day", "thats true. if you lose early its very relaxing"], ["take five minutes away from the screen", "looked out of the window. there is a tree. nice tree"]],
      [["how far are you?", "quarters. i forgot what my room looks like"], ["drink something", "water is here, finally doing one thing right"]],
      [["quarters is huge", "biggest ever for us. i try not to think about it"], ["the other team is tired too", "i hope so, they sounded awake in chat. suspicious"]],
      [["then dont, just play", "just play. that could be a tattoo"], ["they are acting", "haha im acting too. ready, full of energy, sure"]],
      [["bring it home", "trying! lobby is up. bye"], ["last push", "last push. thanks man"]],
    ]),
  s("best", "t", "hype",
    ["who wins this today, tips please", "the team in the top half looks so clean", "first time i watch the whole bracket after losing", "that semi went to game 5 with three overtimes", "somebody streaming the final?"],
    [["b: top half, easy", "c: bottom half has better comms tho"], ["b: three?? i need the replay", "a: one of them was four minutes"], ["b: think the server has it"]],
    [
      [["top half for me", "same. their second man never leaves the spot, its so calm"], ["i always cheer for the unknown team", "right? i dont know their names and i would die for them"]],
      [["calm wins finals", "every time. the loud ones go out in semis"], ["those are the best stories", "two cups ago they were out in round one. look at them now"]],
      [["what do you think, in how many?", "five games. please give us five games"], ["hope they do it", "they wont sleep tonight either way"]],
      [["five with an overtime", "my heart. but yes"], ["write them gg after", "already typing it, both versions"]],
      [["enjoy the final", "you too, its starting"], ["lets watch", "popcorn is ready. later"]],
    ]),

  // ---- the RLCS server
  s("format", "r", "chill",
    ["explain swiss to me like im five", "how many wins do you need to get through again", "play-ins are the best part and i will not discuss it", "do points carry over between the splits", "reading the format page for the third time today"],
    [["b: win three you are in, lose three you are out", "a: oh thats it?"], ["b: play-ins are chaos in the best way"], ["b: they count for the whole season", "a: good to know"]],
    [
      [["three wins in, three losses out", "ok and you always meet teams with the same score?"], ["play-ins have the best upsets", "every time! somebody nobody knows, every time"]],
      [["exactly, thats the whole trick", "so the 2-2 match is basically a final"], ["have you ever played one?", "once. i was so nervous i forgot to buckle up, in a game without belts"]],
      [["the most tense match there is", "ok now i get why people like it"], ["haha did you get through?", "no. but we took a map off a team with a logo"]],
      [["watch one and you never go back", "blocking my whole weekend for it then"], ["thats a story for life", "i bring it up at every family dinner"]],
      [["you wont regret it", "thanks for explaining! saving this. bye"], ["next time the series", "next time. see you there"]],
    ]),
  s("grind", "r", "hype",
    ["three scrim blocks today, i see the ball when i close my eyes", "6 hours of scrims and we learned one thing. it was worth it", "subs scrim as much as starters, nobody talks about that", "sent 14 scrim requests, got 2 answers", "scrimmed a better team and it was the best day this month"],
    [["b: 2 is good honestly", "a: last week it was 0"], ["b: what was the thing?", "a: shut up and rotate"], ["b: losing scrims > winning them"]],
    [
      [["how do you keep that up?", "breaks. twenty minutes outside after each block, no phone"], ["what did you work on?", "the first ten seconds after a kickoff. only that. for hours"]],
      [["outside? brave", "there is a bench. the bench knows everything about our third"], ["thats where games are decided", "right? everybody trains goals and nobody trains the ten seconds before"]],
      [["do you get answers to your requests?", "once you win something, yes. before that its very quiet"], ["did it help?", "we conceded half as much. half!"]],
      [["keep sending them", "every evening at six. like a newsletter"], ["thats massive", "i want to believe it was not luck"]],
      [["hope it pays off in the open", "me too. back to work, cheers"], ["good luck in the next block", "ty, starting in two minutes. later"]],
    ]),
  s("speed", "r", "shock",
    ["the pace got stupid this season", "nobody touches the ball twice anymore", "if you leave the middle for a second you are 0-1 down", "defence is now just attack with your back to the net", "remember when people waited for the ball to land"],
    [["b: everything is a first touch now", "a: my second touch is my best one"], ["b: and it only gets faster"], ["b: cleaner too, not only faster"]],
    [
      [["its more fun to watch though", "to watch, yes. to stand in the net, no"], ["speed without control is nothing", "say it louder for my third"]],
      [["how do you train for it?", "play against better people and lose a lot. there is no second method"], ["haha is he fast?", "he is everywhere. except where the ball is"]],
      [["losing is the method, ok", "its free too"], ["tell him to slow down", "i did. he was gone before i finished the sentence"]],
      [["you get used to it", "slowly. everything in my life is slow except this game"], ["you need him in the big moments", "true. he scored every important goal we have"]],
      [["good luck keeping up", "ty! im two steps behind but moving. bye"], ["then keep him", "never said i wouldnt. cya"]],
    ]),
  s("lan", "r", "hype",
    ["first lan in two months, i already packed", "nobody warns you how loud a lan is", "forgot my controller at home once. once.", "lan chairs are always too low", "shaking hands after losing is the hardest mechanic"],
    [["b: packed two months ahead is wild", "a: three hoodies"], ["b: two controllers, two cables, always"], ["b: bring a cushion, im serious"]],
    [
      [["first one?", "second. at the first one i shook so much i changed my deadzone"], ["what do you take with you?", "two controllers, earplugs, snacks. and socks for some reason everybody forgets socks"]],
      [["did it get better?", "after the first goal. then its the same game as in my room"], ["earplugs?", "for the hotel. my third snores like a diesel"]],
      [["so score early", "easy plan. why didnt our coach say that"], ["separate rooms next time", "the budget says no. the budget snores too"]],
      [["enjoy it, you remember it forever", "i will. even the bad parts are good afterwards"], ["sounds like a great trip", "its the best part of all of this, honestly"]],
      [["good luck there", "thank you!! see you in the crowd maybe"], ["safe travels", "ty, checking the bag for a fourth time. bye"]],
    ]),
  s("sub", "r", "chill",
    ["being a sub is 90 percent water bottles", "sub life: ready for everything, needed for nothing", "played one series as a sub and it was against the top seed", "people think managers only book hotels", "watching from behind the team is a different game"],
    [["b: one series is more than most", "a: we even won a game"], ["b: managers run the whole thing", "c: they really do"], ["b: you learn so much from back there"]],
    [
      [["thats still a huge chance", "it is. i see every mistake from back there, mine too"], ["and how did it go?", "lost 1-3 but the one was mine. i have it on video"]],
      [["the next step is starting", "one day. for now i carry water with pride"], ["against a top seed? respect", "my hands were ice. after the goal they were fine"]],
      [["somebody has to", "and i never spilled. perfect record"], ["nobody takes that one from you", "its my phone background now"]],
      [["your time comes", "i believe that, thats why i get up early"], ["did they say something?", "the coach nodded. once. i think about it daily"]],
      [["rooting for you", "thanks, means a lot. practice starts, bye"], ["a nod is a contract", "haha i will quote you on that. later"]],
    ]),
  s("watch", "r", "hype",
    ["what time does the broadcast start, all the clocks are wrong", "who is watching together this weekend", "i know every caster line by heart", "the early series are always the best ones", "my whole family watches now, my grandma has a favourite team"],
    [["b: an hour earlier than you think, always"], ["b: who does she support?", "a: the ones in blue. any blue"], ["b: im in, snacks ready", "c: same"]],
    [
      [["im watching, all of it", "all of it? thats eleven hours. i respect you"], ["grandma knows ball", "she shouts rotate now. i never taught her that"]],
      [["you need a plan for the breaks", "my plan is pasta"], ["which team is hers?", "blue. she changes the team when they change sides"]],
      [["pasta survives eleven hours", "it has to. do you have a favourite this time?"], ["so she always wins half", "she wins more than i do"]],
      [["whoever plays brave", "good answer. i like the ones who smile after a loss"], ["adopt her strategy", "from today on im also blue"]],
      [["enjoy the weekend", "you too! see you in the chat"], ["greetings to grandma", "ill tell her! she will ask what team you play for. bye"]],
    ]),
];

/** what follows something you did: a friend writes it, you can answer */
const CONGRATS = {
  rank: s("gzrank", "-", "win",
    ["@{me} {myrank}?? lets gooo", "gz on {myrank} @{me}, saw that coming", "ok @{me} is {myrank} now, where is the party"], [],
    [
      [["thanks man, took long enough", "the good ones take long. solo or with a mate?"], ["still cant believe it", "believe it, its written next to your name now"]],
      [["a bit of both", "nice. you staying there or going on?"], ["looks good there right", "looks great. next one soon?"]],
      [["going on, always", "thats what i wanted to hear"], ["first i enjoy this one", "also right, one evening of enjoying"]],
      [["you are next", "haha working on it. gz again man, see you"], ["thanks for writing", "always. enjoy it, cya"]],
    ]),
  club: s("gzclub", "-", "hype",
    ["@{me} signed for {club}!! from this server!", "{club} really took @{me}, so deserved", "remember when @{me} was looking for a mate in here? {club} now"], [],
    [
      [["thank you, feels unreal", "i bet. when is the first practice?"], ["never forget where i started", "and we never let you, dont worry"]],
      [["soon, im nervous", "nervous is good, means it matters"], ["you still get to play with me", "better be true, i tell everybody i know you"]],
      [["ill do my best", "thats all anybody can do. we are watching"], ["ill send you a shirt", "i will wear it to school. every day"]],
      [["thanks for everything", "go get them. proud of you man"], ["see you in queue", "see you there, pro. bye"]],
    ]),
};
/** somebody you know asks for you: the red number on a channel */
const CALLS = [
  s("plans", "-", "chill",
    ["@{me} u on tonight?", "has anybody seen @{me} today", "@{me} best of 3 later, loser says gg first", "told them about your save yesterday @{me}, nobody believes me"], [],
    [
      [["im around, whats up?", "nothing, bored. ranked or something silly?"], ["maybe later", "later is fine, im here anyway. what are you up to?"]],
      [["something silly", "private match, no boost. i bring the excuses"], ["still have some games to play", "respect the grind. dont forget to eat"]],
      [["no boost? you will lose", "i lose with boost too so what changes"], ["thanks dad", "haha somebody has to say it"]],
      [["write me when you are ready", "will do. getting food first, later"], ["ill write you after", "ok cool, no stress. cya"]],
    ]),
];

/** the end of a talk that has no subject of its own, after a few answers */
const BYE = ["aight gotta hop in queue, gl in your games", "fair enough lol, catch you around", "ok food is here, later", "true. ok im off, have a good one", "haha yeah. my duo is waiting, cya", "well said. back to freeplay for me"];
/** under your own post in #lft, a day or two later */
const LFT_BACK = ["@{me} still looking? im {rank}, {region}", "@{me} sent you a request, {rank} here", "@{me} down if you still need one, {region} too"];
/** short posts nobody needs to answer */
const SINGLES = [
  "gm", "gn chat", "gg all", "w", "real", "back", "who is up", "food time", "queue times are so short rn", "ok last one for real", "brb dinner", "this song man", "lets have a good evening everybody",
  "anyone else hungry", "its friday finally", "ranked reset when", "my neck hurts", "update is downloading, 4 minutes", "ok that overtime was fun", "happy to be here", "morning", "what day is it",
  "good games today", "the sunset on this map", "i need a new chair", "water break", "no thoughts only boost", "see you tomorrow", "wow its late", "vc anyone", "ok im warm now", "hello from the train",
];
/** pros: rare, and only friendly and harmless things. {event}: the next big event, when there is one */
const PRO = [
  "gl to everyone playing this weekend", "ggs today, good series", "servers feel good today", "fun 2s queue tonight, ggs all", "good luck in the open everyone", "nice to see so many people in here", "long practice day, now food",
  "thanks for all the support last event", "gg to everybody in the bracket today", "respect to all the teams in the play-ins, its not easy", "warming up, see you out there", "have a nice evening all",
];
const PRO_SEEN = ["yo no way", "wait is that really him", "gl next open!!", "ok who pinged a pro", "hi from the cheap seats", "he talks to us", "best of luck man", "big fan, gl", "casual pro sighting", "screenshotting this", "ayyy gl", "everybody act normal"];
/** the day before and the day of a big event */
const EVENT = [
  ["{event} tomorrow, who is ready", ["nobody", "ready since last week"]], ["cant sleep before {event}", ["same and im only watching", "count small pads"]], ["our bracket for {event} is out, it looks rough", ["they all look rough", "gl, you got this"]],
  ["scrims before {event} anyone? around {mmr}", ["dm me", "we are full, try #scrims"]], ["{event} day lets goooo", ["LETS GO", "gl everybody"]], ["check-in for {event}, dont forget it", ["you saved me", "already done"]],
  ["need one for {event}, our third is out. {rank} or so", ["look in #lft", "bro today of all days"]], ["predictions for {event}?", ["somebody nobody knows makes it far", "upsets everywhere, calling it"]],
];
const MOD = ["english in here please, other languages in dms", "looking for players goes in #lft, ty", "keep it friendly everyone", "no links please", "cup questions go to the cup's own server", "welcome to everybody new today"];

const REACT = {
  sad: ["😤", "💀", "🙏", "😂"], win: ["🔥", "W", "💯", "🏆", "🫡"], funny: ["😂", "💀", "😮"], hype: ["🔥", "⚡", "👀", "🏆"], chill: ["💯", "🤝", "🫡", "W"], shock: ["😮", "👀", "💀"], pro: ["👀", "🔥", "😮", "🫡", "⚡"], lft: ["👀", "🤝", "🙏", "🫡"],
};
const EMOJI = ["🔥", "💀", "👀", "🏆", "❤️", "W", "💯", "😂", "🫡", "🤝", "⚡", "🙏", "😤", "😮"];

const byId = new Map([...TALKS, ...CALLS, ...Object.values(CONGRATS)].map((x) => [x.id, x]));
/** the subject with this id */
const get = (id) => byId.get(String(id)) || null;
const fill = (text, v) => String(text).replace(/\{(\w+)\}/g, (all, k) => (v && v[k] != null ? String(v[k]) : all));
/** "loss:2": the subject and the turn it is at. null: nothing (more) to answer */
function turnOf(th) {
  const m = /^(\w+):(\d+)$/.exec(String(th || "")), x = m && get(m[1]), n = m ? Number(m[2]) : 0;
  return x && x.you[n] ? { talk: x, n, options: x.you[n], last: n === x.you.length - 1 } : null;
}

module.exports = { TALKS, CALLS, CONGRATS, BYE, LFT_BACK, SINGLES, PRO, PRO_SEEN, EVENT, MOD, REACT, EMOJI, get, fill, turnOf };
if (typeof ctx === "object" && ctx) ctx.roadTalks = module.exports;
