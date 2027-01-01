// Ready pieces of the library: words to begin with, pieces and groups of a world. What they are; how they look is the
// library's (ui_library.cpp), and the picture of a word is made like the one of a style (small.cpp).
#pragma once

#include <vector>

#include "model.h"

namespace montage {

struct WordCard {
	const char *id, *de, *en;
	Layer layer;
	const char* style;  // on which look its picture is made
	const char* enText = nullptr;  // the word itself, where it is not the same in both languages
	Layer in(bool german) const {
		Layer y = layer;
		if (!german && enText) y.text = enText;
		return y;
	}
};
inline const std::vector<WordCard>& wordCards() {
	static const std::vector<WordCard> all = [] {
		std::vector<WordCard> v;
		const auto add = [&](const char* id, const char* de, const char* en, const char* style, auto&& make) {
			WordCard c{id, de, en, Layer{}, style};
			make(c.layer);
			v.push_back(c);
		};
		add("behind", "Hinter dem Auto", "Behind the car", "dark", [](Layer& y) { y.text = "PEAK", y.size = .9f; });
		add("front", "Vor allem", "In front of all", "red", [](Layer& y) { y.text = "WOW", y.place = Front, y.y = -.5f, y.size = .55f, y.edge = {1, .2f, .1f}; });
		add("line", "Zeile unten", "Line below", "real", [](Layer& y) { y.text = "Zeile", y.place = Front, y.font = "Bahnschrift", y.anim = Rise, y.y = .78f, y.size = .4f, y.glow = 0, y.edge = {0, 0, 0}; });
		v.back().enText = "Line";
		add("ball", "Folgt dem Ball", "Follows the ball", "room", [](Layer& y) { y.text = "RESET", y.anchor = AtBall, y.y = -.3f, y.size = .5f, y.edge = {.1f, .8f, 1}; });
		add("fly", "Fliegt durch", "Flies through", "worm", [](Layer& y) { y.text = "GO", y.anim = Through, y.size = .5f, y.edge = {.6f, .3f, 1}; });
		add("beat", "Pocht im Beat", "Beats along", "sunset", [](Layer& y) { y.text = "BEAT", y.anim = Pulse, y.size = .7f, y.edge = {1, .4f, .7f}; });
		return v;
	}();
	return all;
}

/** the library's cards in one row: styles, words, changes, pieces */
inline const std::vector<const char*>& pieceIds() {
	static const std::vector<const char*> all = {"0", "1", "2", "3", "4", "tunnel", "avenue", "cubes", "mirrors"};
	return all;
}
inline size_t cardWord(size_t i) { return styles().size() + i; }
inline size_t cardChange(size_t i) { return cardWord(wordCards().size()) + i; }
inline size_t cardPiece(size_t i) { return cardChange(kTrans) + i; }
inline size_t cardCount() { return cardPiece(pieceIds().size()); }

struct Stadium {
	const char *id, *de, *en;
};
inline const std::vector<Stadium>& stadiums() {
	static const std::vector<Stadium> all = {{"", "Das vom Replay", "The replay's own"}, {"Stadium_P", "DFH Stadium", "DFH Stadium"}, {"Stadium_Foggy_P", "DFH Nebel", "DFH foggy"}, {"stadium_day_p", "DFH Tag", "DFH day"}, {"EuroStadium_P", "Mannfield", "Mannfield"}, {"EuroStadium_Night_P", "Mannfield Nacht", "Mannfield night"},
	    {"Park_P", "Beckwith Park", "Beckwith Park"}, {"Park_Night_P", "Beckwith Nacht", "Beckwith midnight"}, {"TrainStation_P", "Urban Central", "Urban Central"}, {"TrainStation_Dawn_P", "Urban Morgen", "Urban dawn"}, {"UtopiaStadium_P", "Utopia", "Utopia"}, {"UtopiaStadium_Dusk_P", "Utopia Abend", "Utopia dusk"},
	    {"NeoTokyo_Standard_P", "Neo Tokyo", "Neo Tokyo"}, {"cs_p", "Champions Field", "Champions Field"}, {"cs_day_p", "Champions Tag", "Champions day"}, {"wasteland_s_p", "Wasteland", "Wasteland"}, {"beach_P", "Salty Shores", "Salty Shores"}, {"beach_night_p", "Salty Nacht", "Salty night"},
	    {"farm_p", "Farmstead", "Farmstead"}, {"CHN_Stadium_P", "Forbidden Temple", "Forbidden Temple"}, {"UF_Day_P", "Futura Garden", "Futura Garden"}, {"UF_Night_P", "Futura Nacht", "Futura night"}, {"music_p", "Neon Fields", "Neon Fields"}, {"Underwater_P", "AquaDome", "AquaDome"}};
	return all;
}

}  // namespace montage
