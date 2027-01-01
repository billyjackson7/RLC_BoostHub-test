#include "gamemenu.h"

#include <algorithm>
#include <cmath>
#include <iterator>

namespace rlcc {
namespace gamemenu {

std::vector<Item> items(Context c, const Profile& p, bool behind, bool searching) {
	std::vector<Item> out;
	if (c == Context::Pause) {
		out.push_back({Action::Resume, true, ""});
		out.push_back({Action::Settings, true, ""});
		out.push_back({Action::Stats, true, ""});
		if (p.canSetResult) out.push_back({Action::SetResult, true, ""});
		if (p.canSimRest) out.push_back({Action::SimRest, true, ""});
		if (p.canForfeit) out.push_back({Action::Forfeit, behind, behind ? "" : "behind"});
	} else if (c == Context::Post) {
		if (p.canSearch) out.push_back({Action::SearchAgain, !searching, searching ? "searching" : ""});
		// "Free play" and "Play again" only after a ranked match (canSearch), never after a cup, 6Mans or a career match
		if (p.canSearch && p.report.rl) out.push_back({Action::FreePlay, true, ""});
		out.push_back({Action::ToHub, true, ""});
		out.push_back({Action::Settings, true, ""});
	}
	return out;
}

namespace {
int firstEnabled(const std::vector<Item>& list) {
	for (size_t i = 0; i < list.size(); i++)
		if (list[i].enabled) return static_cast<int>(i);
	return 0;
}
}  // namespace

void open(State& s, Context c, const std::string& top, int64_t now) {
	s.ctx = c;
	s.shown = Shown::Open;
	s.hidden = false;
	s.focus = 0;
	s.page = Page::Result;
	s.stats = false;
	s.edit = false;
	s.asked = 0;
	s.said.clear();
	s.who = -1;
	// the menu ours opens over: the pause opens before Rocket League says its pause menu is on top, so a top that is
	// not the pause menu (still "RootMenuMovie" from before the match) is no root: the next top change sets it
	s.root = c == Context::Pause && top.find("MidGame") == std::string::npos ? std::string() : top;
	s.at = now;
	s.holdSince = 0;
	s.searching = false;
	s.own = false;
	s.escUp = s.forfeitUp = false;
}

bool escape(State& s, bool down, bool tapped, int64_t now) {
	if (!s.escUp) {
		if (!down && !tapped && now - s.at >= kFreshMs) s.escUp = true;
		return false;
	}
	if (!down && !tapped) return false;
	s.escUp = false;
	return true;
}

bool forfeitHeld(State& s, bool down) {
	if (!down) s.forfeitUp = true;
	return down && s.forfeitUp;
}

bool pauseUses(const std::string& key) {
	if (key == "Up" || key == "Down" || key == "Enter" || key == "Escape") return true;
	const Btn b = buttonOf(key);
	return b == Btn::Up || b == Btn::Down || b == Btn::A || b == Btn::B || b == Btn::Start;
}

void move(State& s, const std::vector<Item>& list, int dir) {
	if (list.empty() || !dir) return;
	int i = std::max(0, std::min(static_cast<int>(list.size()) - 1, s.focus));
	for (int k = i + dir; k >= 0 && k < static_cast<int>(list.size()); k += dir) {
		if (list[static_cast<size_t>(k)].enabled) {
			s.focus = k;
			s.holdSince = 0;
			return;
		}
	}
}

void page(State& s, int dir) {
	int p = static_cast<int>(s.page) + (dir < 0 ? -1 : 1);
	p = (p % kPages + kPages) % kPages;
	s.page = static_cast<Page>(p);
}

int shownPlayer(const State& s, int count, int me) {
	if (count <= 0) return -1;
	if (s.who >= 0 && s.who < count) return s.who;
	return me >= 0 && me < count ? me : 0;
}

void pickPlayer(State& s, int count, int me, int dir) {
	if (count <= 0 || !dir) return;
	const int at = shownPlayer(s, count, me);
	s.who = ((at + (dir < 0 ? -1 : 1)) % count + count) % count;
}

Action pick(const State& s, const std::vector<Item>& list) {
	if (s.focus < 0 || s.focus >= static_cast<int>(list.size())) return Action::Cancel;
	const Item& it = list[static_cast<size_t>(s.focus)];
	return it.enabled ? it.action : Action::Cancel;
}

bool coversMenu(Context c, const std::string& top) {
	if (c == Context::Pause) return top.find("MidGame") != std::string::npos;
	if (c == Context::Post) return top.find("EndGame") != std::string::npos;
	return false;
}

bool topChanged(State& s, const std::string& top, int64_t now) {
	if (s.shown == Shown::Closed) return false;
	const bool none = top.empty() || top == "None";
	// ours took Rocket League's menu away itself: its stack is empty now, ours stays
	if (none && s.own && s.shown == Shown::Open) return false;
	if (none) {
		// Rocket League's menu went: the game runs again (resumed there, or by us)
		close(s);
		return false;
	}
	if (s.root.empty()) s.root = top;  // opened before the first menu change: the first one is the root
	// back at the root after the settings (not the root put back for them in the same moment)
	if (s.shown == Shown::Away && top == s.root && now - s.at >= 250) {
		s.shown = Shown::Open;
		s.at = now;
		s.escUp = s.forfeitUp = false;  // the Escape that left the settings is no "resume" either
		return true;
	}
	return false;
}

void resuming(State& s, int64_t now) {
	s.shown = Shown::Resuming;
	s.at = now;
	s.holdSince = 0;
}

void away(State& s, int64_t now) {
	s.shown = Shown::Away;
	s.at = now;
	s.holdSince = 0;
}

void close(State& s) {
	s.edit = false;
	s.asked = 0;
	s.said.clear();
	s.shown = Shown::Closed;
	s.hidden = false;
	s.ctx = Context::None;
	s.holdSince = 0;
	s.searching = false;
	s.own = false;
	s.root.clear();
}

bool takesInput(const State& s) { return s.shown == Shown::Open && !s.hidden; }

Btn buttonOf(const std::string& n) {
	if (n == "XboxTypeS_DPad_Up" || n == "Gamepad_LeftStick_Up") return Btn::Up;
	if (n == "XboxTypeS_DPad_Down" || n == "Gamepad_LeftStick_Down") return Btn::Down;
	if (n == "XboxTypeS_DPad_Left" || n == "Gamepad_LeftStick_Left") return Btn::Left;
	if (n == "XboxTypeS_DPad_Right" || n == "Gamepad_LeftStick_Right") return Btn::Right;
	if (n == "XboxTypeS_A") return Btn::A;
	if (n == "XboxTypeS_X") return Btn::X;
	if (n == "XboxTypeS_Y") return Btn::Y;
	if (n == "XboxTypeS_B") return Btn::B;
	if (n == "XboxTypeS_Start") return Btn::Start;
	if (n == "XboxTypeS_LeftShoulder") return Btn::LB;
	if (n == "XboxTypeS_RightShoulder") return Btn::RB;
	if (n == "XboxTypeS_LeftTrigger") return Btn::LT;
	if (n == "XboxTypeS_RightTrigger") return Btn::RT;
	return Btn::None;
}

bool isStick(const std::string& n) { return n.rfind("Gamepad_LeftStick_", 0) == 0; }

float played(int gameTime, int secondsRemaining, bool overtime, float overtimePlayed) {
	const float length = static_cast<float>(std::max(0, gameTime));
	if (overtime) return length + std::max(0.f, overtimePlayed);
	return std::max(0.f, length - static_cast<float>(std::max(0, secondsRemaining)));
}

void scoreGoals(std::vector<Mark>& marks, std::map<std::string, int>& seen, const std::vector<Player>& players, float t) {
	for (const Player& p : players) {
		if (p.name.empty() || (p.team != 0 && p.team != 1)) continue;
		auto it = seen.find(p.name);
		if (it == seen.end()) {
			seen[p.name] = p.goals;
			continue;
		}
		const int before = it->second;
		it->second = p.goals;
		if (p.goals <= before) continue;  // the same, or fewer (a new match under the same names)
		// the game's stat events may have marked the newest one already (only marks from before this look count)
		bool known = false;
		for (const Mark& m : marks)
			if (m.stat == Stat::Goal && m.who == p.name && std::fabs(m.t - t) <= 6.f) known = true;
		for (int k = before; k < p.goals - (known ? 1 : 0); k++) {
			Mark m;
			m.stat = Stat::Goal;
			m.team = p.team;
			m.who = p.name;
			m.t = t;
			addMark(marks, m);
		}
	}
}
bool visible(const State& s) { return s.shown == Shown::Open; }

Stat statOf(const std::string& n) {
	auto has = [&](const char* w) { return n.find(w) != std::string::npos; };
	if (has("OwnGoal") || has("Assist") || has("PoolShot")) return Stat::None;
	if (has("Goal")) return Stat::Goal;
	if (has("Save")) return Stat::Save;
	if (has("Shot")) return Stat::Shot;
	return Stat::None;
}

// Some modes omit stat notifications. Match changes in the scoreboard to nearby native marks.
void scoreDetails(std::vector<Mark>& marks, std::map<std::string,Counts>& seen,
                  const std::vector<Player>& players, float t, int speed) {
    for (auto& m : marks)
        if (m.stat == Stat::Goal && !m.speed && std::fabs(m.t-t) < .3f) m.speed = speed;
    for (const auto& p : players) {
        if (p.name.empty() || (p.team != 0 && p.team != 1)) continue;
        auto [it, first] = seen.emplace(p.name, Counts{p.saves,p.assists});
        if (first) continue;
        const Counts old = it->second;
        it->second = {p.saves,p.assists};
        if (p.saves > old.saves) {
            bool recorded = false;
            for (const auto& m : marks)
                if (m.stat == Stat::Save && m.who == p.name && std::fabs(m.t-t) < .5f) recorded = true;
            if (!recorded) addMark(marks,{Stat::Save,p.team,0,0,p.name,t});
        }
        if (p.assists > old.assists) {
            for (auto m=marks.rbegin();m!=marks.rend();++m)
                if (m->stat==Stat::Goal && m->team==p.team && m->who!=p.name && std::fabs(m->t-t)<=2.f) {
                    m->assist=p.name;
                    break;
                }
        }
    }
}

void addMark(std::vector<Mark>& list, const Mark& m) {
	if (m.stat == Stat::None) return;
	if (m.stat == Stat::Goal) {
		// the shot that scored (same player, a moment before): it becomes the goal
		for (auto it = list.rbegin(); it != list.rend(); ++it) {
			if (m.t - it->t > 3.f) break;
			if (it->stat == Stat::Shot && it->who == m.who && it->team == m.team) {
				list.erase(std::next(it).base());
				break;
			}
		}
	}
	list.push_back(m);
	if (list.size() > kMaxMarks) list.erase(list.begin(), list.begin() + static_cast<long>(list.size() - kMaxMarks));
}

const char* actionKey(Action a) {
	switch (a) {
	case Action::Resume: return "resume";
	case Action::Settings: return "settings";
	case Action::Stats: return "stats";
	case Action::SetResult: return "set-result";
	case Action::SimRest: return "sim-rest";
	case Action::ApplyResult: return "apply-result";
	case Action::Forfeit: return "forfeit";
	case Action::SearchAgain: return "search";
	case Action::FreePlay: return "free-play";
	case Action::ToHub: return "hub";
	default: return "cancel";
	}
}

const char* pageKey(Page p) {
	switch (p) {
	case Page::Stats: return "stats";
	case Page::Analysis: return "analysis";
	case Page::Highlights: return "highlights";
	default: return "result";
	}
}

std::string label(Action a, bool de) {
	switch (a) {
	case Action::Resume: return de ? "Fortsetzen" : "Resume";
	case Action::Settings: return de ? "Einstellungen" : "Settings";
	case Action::Stats: return de ? "Match-Statistiken" : "Match stats";
	case Action::SetResult: return de ? "Ergebnis eintragen" : "Set result";
	case Action::SimRest: return de ? "Rest simulieren" : "Sim the rest";
	case Action::ApplyResult: return de ? "\xC3\x9C" "bernehmen" : "Apply";
	case Action::Forfeit: return de ? "Aufgeben" : "Forfeit";
	case Action::SearchAgain: return de ? "N\xC3\xA4" "chstes Spiel" : "Next match";
	case Action::FreePlay: return de ? "Freies Spiel" : "Free play";
	case Action::ToHub: return de ? "Zur\xC3\xBC" "ck zum Hub" : "Back to the hub";
	default: return "";
	}
}

// ------------------------------------------------------------------ "Set result"

namespace {
constexpr int kMaxValue = 99;
int sumOf(const ResultEdit& e, int team, int col) {
	int n = 0;
	for (const EditRow& r : e.rows)
		if (r.team == team) n += r.v[col];
	return n;
}
/** the lowest score a team can have: its players' goals, and what the user's own goals and assists need */
int leastScore(const ResultEdit& e, int team) {
	int n = sumOf(e, team, 0);
	for (const EditRow& r : e.rows)
		if (r.team == team && r.me) n = std::max(n, r.v[0] + r.v[1]);
	return std::min(kMaxValue, n);
}
/**
 * No more assists than there can be: nobody assists their own goal, and a team has no more of them than goals. Too many
 * go from the last player on, `keep` (whose number was just entered) after the others and the user last of all.
 */
void trimAssists(ResultEdit& e, int team, const EditRow* keep) {
	for (EditRow& r : e.rows)
		if (r.team == team) r.v[1] = std::min(r.v[1], std::max(0, e.score[team] - r.v[0]));
	int over = sumOf(e, team, 1) - e.score[team];
	for (int turn = 0; turn < 3; turn++)
		for (int i = static_cast<int>(e.rows.size()) - 1; over > 0 && i >= 0; i--) {
			EditRow& r = e.rows[static_cast<size_t>(i)];
			if (r.team != team || (r.me ? 2 : &r == keep ? 1 : 0) != turn) continue;
			const int cut = std::min(over, r.v[1]);
			r.v[1] -= cut, over -= cut;
		}
}
/** a value in focus set, and what depends on it with it */
void put(ResultEdit& e, int value) {
	value = std::max(0, std::min(kMaxValue, value));
	if (e.line == 0) {
		const int t = e.col == 1 ? 1 : 0;
		e.score[t] = std::max(value, leastScore(e, t));
		trimAssists(e, t, nullptr);
		return;
	}
	if (e.line < 1 || e.line > static_cast<int>(e.rows.size())) return;
	EditRow& r = e.rows[static_cast<size_t>(e.line - 1)];
	const int c = std::max(0, std::min(2, e.col));
	r.v[c] = value;
	if (c == 0) e.score[r.team] = std::max(e.score[r.team], leastScore(e, r.team));
	trimAssists(e, r.team, &r);
}
}  // namespace

ResultEdit editFrom(const Snap& s) {
	ResultEdit e;
	e.ot = s.ot;
	for (int t = 0; t < 2; t++) {
		e.score[t] = std::max(0, std::min(kMaxValue, s.score[t]));
		for (const Player& p : s.players) {
			if (p.team != t || e.rows.size() >= 8) continue;
			EditRow r;
			r.name = p.name, r.team = t, r.me = p.me, r.bot = p.bot;
			r.v[0] = std::max(0, p.goals), r.v[1] = std::max(0, p.assists), r.v[2] = std::max(0, p.saves);
			r.shots = std::max(p.shots, p.goals);
			e.rows.push_back(r);
		}
		e.score[t] = std::max(e.score[t], std::min(kMaxValue, sumOf(e, t, 0)));
		trimAssists(e, t, nullptr);
	}
	return e;
}

void editMove(ResultEdit& e, int dx, int dy) {
	if (dy) e.line = std::max(0, std::min(e.lines() - 1, e.line + (dy < 0 ? -1 : 1)));
	if (dx) e.col += dx < 0 ? -1 : 1;
	e.col = std::max(0, std::min(e.cols(e.line) - 1, e.col));
}

void editStep(ResultEdit& e, int by) {
	if (!by) return;
	if (e.line == e.otLine()) {
		e.ot = !e.ot;
		return;
	}
	const int now = e.line == 0 ? e.score[e.col == 1 ? 1 : 0] : e.line <= static_cast<int>(e.rows.size()) ? e.rows[static_cast<size_t>(e.line - 1)].v[std::max(0, std::min(2, e.col))] : 0;
	put(e, now + (by < 0 ? -1 : 1));
}

void editSet(ResultEdit& e, int value) {
	if (e.line <= static_cast<int>(e.rows.size())) put(e, value);
}

int openGoals(const ResultEdit& e) {
	int n = 0;
	for (int t = 0; t < 2; t++) n += std::max(0, e.score[t] - sumOf(e, t, 0));
	return n;
}

std::vector<int> editShots(const ResultEdit& e) {
	std::vector<int> shots;
	for (const EditRow& r : e.rows) shots.push_back(std::max(r.shots, r.v[0]));
	for (int t = 0; t < 2; t++) {
		// every save was a shot of the other side that did not go in; the user gets one only when nobody else is there
		int open = sumOf(e, 1 - t, 2);
		bool others = false;
		for (size_t i = 0; i < e.rows.size(); i++)
			if (e.rows[i].team == t) open -= shots[i] - e.rows[i].v[0], others = others || !e.rows[i].me;
		for (; open > 0; open--) {
			int to = -1;
			for (size_t i = 0; i < e.rows.size(); i++) {
				if (e.rows[i].team != t || (others && e.rows[i].me)) continue;
				if (to < 0 || shots[i] - e.rows[i].v[0] < shots[static_cast<size_t>(to)] - e.rows[static_cast<size_t>(to)].v[0]) to = static_cast<int>(i);
			}
			if (to < 0) break;
			shots[static_cast<size_t>(to)]++;
		}
	}
	return shots;
}

std::string editWhy(const ResultEdit& e) { return e.score[0] == e.score[1] ? "draw" : ""; }

Json resultEvent(int match, const ResultEdit& e, int myTeam) {
	Json j = Json::object();
	j.set("action", "set");
	j.set("match", match);
	j.set("team", myTeam == 1 ? 1 : 0);
	Json s = Json::array();
	s.push(e.score[0]), s.push(e.score[1]);
	j.set("score", s);
	j.set("overtime", e.ot);
	const std::vector<int> shots = editShots(e);
	Json list = Json::array();
	for (size_t i = 0; i < e.rows.size(); i++) {
		const EditRow& r = e.rows[i];
		Json p = Json::object();
		p.set("name", r.name), p.set("team", r.team), p.set("me", r.me), p.set("bot", r.bot);
		p.set("goals", r.v[0]), p.set("assists", r.v[1]), p.set("saves", r.v[2]), p.set("shots", shots[i]);
		list.push(p);
	}
	j.set("players", list);
	return j;
}

Json simEvent(int match, const Snap& s) {
	Json j = Json::object();
	j.set("action", "sim");
	j.set("match", match);
	j.set("team", s.myTeam == 1 ? 1 : 0);
	Json sc = Json::array();
	sc.push(s.score[0]), sc.push(s.score[1]);
	j.set("score", sc);
	j.set("overtime", s.ot);
	j.set("seconds", std::max(0, s.secs));
	Json list = Json::array();
	for (const Player& r : s.players) {
		if (r.team != 0 && r.team != 1) continue;
		Json p = Json::object();
		p.set("name", r.name), p.set("team", r.team), p.set("me", r.me), p.set("bot", r.bot);
		p.set("score", r.score), p.set("goals", r.goals), p.set("assists", r.assists), p.set("saves", r.saves), p.set("shots", r.shots);
		list.push(p);
	}
	j.set("players", list);
	return j;
}

std::string whyText(const std::string& w, bool de) {
	if (w.empty()) return "";
	if (w == "draw") return de ? "Unentschieden geht nicht" : "It cannot end in a draw";
	if (w == "off") return de ? "In den Einstellungen des Hubs ausgeschaltet" : "Switched off in the hub's settings";
	if (w == "ended" || w == "ot-decided") return de ? "Das Match ist schon entschieden" : "The match is decided already";
	if (w == "no-answer") return de ? "Der Hub antwortet nicht" : "The hub does not answer";
	if (w == "busy") return de ? "Einen Moment, der Hub rechnet noch" : "One moment, the hub is still busy";
	return de ? "Das ging nicht, das Match l\xC3\xA4uft weiter" : "That did not work, the match goes on";
}

std::string sublabel(Action a, bool de) {
	switch (a) {
	case Action::Resume: return de ? "Zur\xC3\xBC" "ck ins Match" : "Back into the match";
	case Action::Settings: return de ? "Rocket Leagues Einstellungen" : "Rocket League's settings";
	case Action::Stats: return de ? "Aktuelle Spiel\xC3\xBC" "bersicht" : "The match so far";
	case Action::SetResult: return de ? "Endstand und Statistiken von Hand" : "Final score and stats by hand";
	case Action::SimRest: return de ? "Gedr\xC3\xBC" "ckt halten: ab diesem Stand" : "Hold: from this score and clock";
	case Action::Forfeit: return de ? "Gedr\xC3\xBC" "ckt halten" : "Hold to give up";
	case Action::SearchAgain: return de ? "Gleicher Modus, neue Gegner" : "Same mode, new opponents";
	case Action::ToHub: return de ? "Ergebnis im Hub" : "The result in the hub";
	default: return "";
	}
}

bool goalPoint(int team, float x, float y, float z, float vx, float vy, float vz, bool scored, float& gx, float& gz) {
	const float goalY = team == 1 ? -kGoalY : kGoalY;
	const float dir = team == 1 ? -1.f : 1.f;  // the way to that goal along y
	float px = x, pz = z;
	if (!scored) {
		const float along = vy * dir;
		if (along <= 1.f) return false;  // not towards that goal
		const float t = (goalY - y) * dir / along;
		if (t < 0.f || t > 4.f) return false;
		px = x + vx * t;
		pz = z + vz * t - 0.5f * 650.f * t * t;  // the game's gravity
		if (pz < 93.f) pz = 93.f;                 // it bounced: low
	}
	// seen from the shooter: blue looks towards +y, its left is -x; orange looks towards -y, its left is +x
	gx = team == 1 ? -px : px;
	gz = pz;
	gx = std::max(-kGoalHalfW * 1.6f, std::min(kGoalHalfW * 1.6f, gx));
	gz = std::max(0.f, std::min(kGoalH * 1.6f, gz));
	return true;
}

std::string pageLabel(Page p, bool de) {
	switch (p) {
	case Page::Stats: return de ? "Statistiken" : "Stats";
	case Page::Analysis: return de ? "Analyse" : "Analysis";
	case Page::Highlights: return "Highlights";
	default: return de ? "Ergebnis" : "Result";
	}
}

}  // namespace gamemenu
}  // namespace rlcc
