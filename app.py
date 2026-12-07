import random
import uuid
from operator import itemgetter
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)
GAMES = {}

def create_deck(seed=None):
    rng = random.Random(seed)
    categories = ("珠寶", "文物", "古董", "名畫")
    deck = []
    idx = 1
    for cat in categories:
        for val, fake in ((20, False), (60, False), (100, False), (1, True), (1, True)):
            deck.append({"id": idx, "category": cat, "value": val, "is_fake": fake})
            idx += 1
    rng.shuffle(deck)
    return deck[:10]

def get_public_state(game, viewer_id=None):
    round_idx = game.get("round_index", 0)
    deck = game.get("deck", [])
    current_item = None
    if 0 <= round_idx < len(deck):
        raw_item = deck.pop(round_idx)
        deck.insert(round_idx, raw_item)
        current_item = {"id": raw_item.get("id"), "category": raw_item.get("category")}

    players_public = []
    for p in game.get("players", []):
        pid = p.get("id")
        is_self = (viewer_id is not None and pid == viewer_id)
        private_notes = list(p.get("appraised_log", [])) if is_self else []
        items_view = []
        for it in p.get("items", []):
            if game.get("phase") == "SETTLEMENT":
                items_view.append({
                    "category": it.get("category"), "paid": it.get("paid"),
                    "value": it.get("value"), "is_fake": it.get("is_fake"),
                    "final_val": it.get("final_val", it.get("value")), "profit": it.get("profit", 0)
                })
            else:
                items_view.append({"category": it.get("category"), "paid": it.get("paid")})

        players_public.append({
            "id": pid, "name": p.get("name"), "seat": p.get("seat"),
            "money": p.get("money"), "appraisals_left": p.get("appraisals_left"),
            "items_count": len(p.get("items", [])), "items": items_view, "private_notes": private_notes
        })

    active_player_id = None
    if game.get("phase") == "APPRAISAL" and game.get("appraisal_queue"):
        active_player_id = next(iter(game.get("appraisal_queue")))
    elif game.get("phase") == "AUCTION" and game.get("active_bidders"):
        active_player_id = next(iter(game.get("active_bidders")))

    return {
        "game_id": game.get("game_id"), "version": game.get("version"), "phase": game.get("phase"),
        "round": round_idx + 1, "total_rounds": len(deck), "current_item": current_item,
        "players": players_public, "active_player_id": active_player_id,
        "current_bid": game.get("current_bid", 0), "highest_bidder_id": game.get("highest_bidder_id"),
        "highest_bidder_name": game.get("highest_bidder_name"), "bid_history": list(game.get("bid_history", [])),
        "market_event": game.get("market_event"), "ranking": game.get("ranking", []), "last_event": game.get("last_event")
    }

def find_player(game, pid):
    for p in game.get("players", []):
        if p.get("id") == pid:
            return p
    return None

def start_round(game):
    round_idx = game.get("round_index", 0)
    deck = game.get("deck", [])
    if round_idx >= len(deck):
        value_collection(game)
        return
    item = deck.pop(round_idx)
    deck.insert(round_idx, item)
    game["phase"] = "APPRAISAL"
    game["appraisal_queue"] = [p.get("id") for p in game.get("players", [])]
    game["active_bidders"] = [p.get("id") for p in game.get("players", [])]
    game["current_bid"] = 0
    game["highest_bidder_id"] = None
    game["highest_bidder_name"] = None
    game["bid_history"] = []
    game["last_event"] = {
        "type": "REVEAL_ITEM", "round": round_idx + 1, "category": item.get("category"),
        "message": f"第 {round_idx + 1} 回合商品揭幕：【{item.get('category')}】！進入鑑定階段。"
    }

def appraise(game, player_id, do_appraise):
    if game.get("phase") != "APPRAISAL":
        return False, "目前非鑑定階段"
    queue = game.get("appraisal_queue", [])
    if not queue or next(iter(queue)) != player_id:
        return False, "尚未輪到您進行鑑定"
    player = find_player(game, player_id)
    round_idx = game.get("round_index", 0)
    deck = game.get("deck", [])
    item = deck.pop(round_idx)
    deck.insert(round_idx, item)
    queue.pop(0)

    if do_appraise:
        if player.get("appraisals_left", 0) <= 0:
            return False, "鑑定次數已用完"
        if player.get("money", 0) < 10:
            return False, "資金不足 10k"
        player["money"] -= 10
        player["appraisals_left"] -= 1
        status_text = "贗品（價值 1k）" if item.get("is_fake") else "真品"
        player.get("appraised_log").append({"round": round_idx + 1, "category": item.get("category"), "result": status_text})
        game["last_event"] = {"type": "APPRAISE_DONE", "player_id": player_id, "message": f"{player.get('name')} 花費 10k 完成了私密鑑定。"}
    else:
        game["last_event"] = {"type": "APPRAISE_DONE", "player_id": player_id, "message": f"{player.get('name')} 跳過了鑑定。"}

    if not queue:
        game["phase"] = "AUCTION"
        game["active_bidders"] = [p.get("id") for p in game.get("players", [])]
        game["last_event"] = {"type": "START_AUCTION", "message": "鑑定結束，開始競標拍賣！每次加價至少 10k。"}
    return True, "OK"

def place_bid(game, player_id, amount):
    if game.get("phase") != "AUCTION":
        return False, "目前非拍賣階段"
    bidders = game.get("active_bidders", [])
    if not bidders or next(iter(bidders)) != player_id:
        return False, "尚未輪到您出價"
    player = find_player(game, player_id)
    min_req = game.get("current_bid", 0) + 10

    if amount == 0:
        bidders.pop(0)
        game.get("bid_history").append({"player": player.get("name"), "amount": 0, "action": "棄標退出"})
        game["last_event"] = {"type": "BID_PASS", "player_id": player_id, "message": f"{player.get('name')} 選擇棄標退出。"}
        check_auction_end(game)
        return True, "OK"

    if not isinstance(amount, int) or amount < min_req:
        return False, f"至少需出價 {min_req}k"
    if amount > player.get("money", 0):
        return False, f"不可超過現金（{player.get('money')}k）"

    game["current_bid"] = amount
    game["highest_bidder_id"] = player_id
    game["highest_bidder_name"] = player.get("name")
    game.get("bid_history").append({"player": player.get("name"), "amount": amount, "action": f"出價 {amount}k"})
    bidders.append(bidders.pop(0))
    game["last_event"] = {"type": "BID_RAISE", "player_id": player_id, "amount": amount, "message": f"{player.get('name')} 舉牌出價 {amount}k！"}
    check_auction_end(game)
    return True, "OK"

def check_auction_end(game):
    bidders = game.get("active_bidders", [])
    highest_id = game.get("highest_bidder_id")
    while bidders:
        nxt_id = next(iter(bidders))
        if nxt_id == highest_id and len(bidders) == 1:
            break
        nxt_player = find_player(game, nxt_id)
        if nxt_player.get("money", 0) < game.get("current_bid", 0) + 10:
            bidders.pop(0)
            game.get("bid_history").append({"player": nxt_player.get("name"), "amount": 0, "action": "現金不足自動退出"})
        else:
            break

    if len(bidders) == 0 and highest_id is None:
        close_auction(game, unsold=True)
    elif len(bidders) == 1 and next(iter(bidders)) == highest_id:
        close_auction(game, unsold=False)

def close_auction(game, unsold=False):
    round_idx = game.get("round_index", 0)
    deck = game.get("deck", [])
    item = deck.pop(round_idx)
    deck.insert(round_idx, item)
    game["phase"] = "ROUND_RESULT"
    if unsold:
        game["last_event"] = {"type": "HAMMER_UNSOLD", "category": item.get("category"), "message": f"無人出價！【{item.get('category')}】流標移出。"}
    else:
        winner = find_player(game, game.get("highest_bidder_id"))
        price = game.get("current_bid", 0)
        winner["money"] -= price
        won_item = dict(item)
        won_item["paid"] = price
        winner.get("items").append(won_item)
        game["last_event"] = {"type": "HAMMER_SOLD", "winner_id": winner.get("id"), "amount": price, "category": item.get("category"), "message": f"落槌成交！{winner.get('name')} 以 {price}k 得標【{item.get('category')}】！"}

def value_collection(game):
    rng = game.get("rng")
    cat = rng.choice(("珠寶", "文物", "古董", "名畫"))
    rate = rng.choice((0.2, 0.0, -0.2))
    label = "+20%" if rate == 0.2 else ("0%（無波動）" if rate == 0.0 else "-20%")
    game["market_event"] = {"category": cat, "rate": rate, "label": label}

    rows = []
    for p in game.get("players", []):
        val_sum = 0.0
        for it in p.get("items", []):
            base = it.get("value", 0)
            f_val = round(base * (1.0 + rate), 1) if it.get("category") == cat else float(base)
            it["final_val"] = f_val
            it["profit"] = round(f_val - it.get("paid", 0), 1)
            val_sum += f_val
        rows.append({"player_id": p.get("id"), "name": p.get("name"), "seat": p.get("seat"), "cash": p.get("money", 0), "items_value": round(val_sum, 1), "total_wealth": round(p.get("money", 0) + val_sum, 1)})

    rows.sort(key=itemgetter("total_wealth", "cash"), reverse=True)
    for idx, r in enumerate(rows, 1):
        r["rank"] = idx
    game["ranking"] = rows
    game["phase"] = "SETTLEMENT"
    top = next(iter(rows))
    game["last_event"] = {"type": "MARKET_SETTLEMENT", "category": cat, "label": label, "winner_name": top.get("name"), "message": f"市場波動：【{cat}】{label}！最終贏家為 {top.get('name')}！"}

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/new_game", methods=["POST"])
def api_new_game():
    data = request.get_json(silent=True) or {}
    names = [str(n).strip() for n in data.get("players", []) if str(n).strip()]
    if len(names) not in (3, 4):
        return jsonify({"ok": False, "error": "遊玩人數必須為 3 至 4 人"}), 400
    rng = random.Random(data.get("seed"))
    rng.shuffle(names)
    players = [{"id": f"p{i+1}", "name": n, "seat": i+1, "money": 200, "appraisals_left": 2, "items": [], "appraised_log": []} for i, n in enumerate(names)]
    gid = str(uuid.uuid4())[:8]
    game = {"game_id": gid, "version": 1, "rng": rng, "deck": create_deck(data.get("seed")), "players": players, "round_index": 0, "phase": "APPRAISAL"}
    start_round(game)
    GAMES[gid] = game
    return jsonify({"ok": True, "state": get_public_state(game)})

@app.route("/api/state", methods=["GET"])
def api_state():
    game = GAMES.get(request.args.get("game_id", ""))
    if not game:
        return jsonify({"ok": False, "error": "找不到局號"}), 404
    return jsonify({"ok": True, "state": get_public_state(game, request.args.get("viewer_id"))})

@app.route("/api/action", methods=["POST"])
def api_action():
    data = request.get_json(silent=True) or {}
    game = GAMES.get(data.get("game_id", ""))
    if not game:
        return jsonify({"ok": False, "error": "局號不存在"}), 404
    if data.get("version") != game.get("version"):
        return jsonify({"ok": False, "error": "狀態已更新，請重新確認", "state": get_public_state(game, data.get("viewer_id"))}), 409
    act = data.get("action")
    if act == "APPRAISE":
        ok, msg = appraise(game, data.get("player_id"), bool(data.get("do_appraise", False)))
    elif act == "BID":
        ok, msg = place_bid(game, data.get("player_id"), data.get("amount"))
    elif act == "NEXT_ROUND":
        if game.get("phase") != "ROUND_RESULT":
            ok, msg = False, "目前無法進下一回合"
        else:
            game["round_index"] += 1
            start_round(game)
            ok, msg = True, "OK"
    else:
        ok, msg = False, "無效指令"
    if not ok:
        return jsonify({"ok": False, "error": msg, "state": get_public_state(game, data.get("viewer_id"))}), 400
    game["version"] += 1
    return jsonify({"ok": True, "state": get_public_state(game, data.get("viewer_id"))})

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
