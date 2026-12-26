def calculate_consensus(signals):
    if not signals:
        return 0.0

    votes = {}
    for signal in signals:
        direction = signal["direction"]
        votes[direction] = votes.get(direction, 0) + 1

    max_votes = max(votes.values())
    consensus = (max_votes / len(signals)) * 100
    return round(consensus, 2)


def calculate_weighted_consensus(signals):
    if not signals:
        return 0.0

    votes = {}
    for signal in signals:
        direction = signal["direction"]
        confidence = signal.get("confidence", 50)
        votes[direction] = votes.get(direction, 0) + confidence

    max_vote = max(votes.values())
    total_vote = sum(votes.values())
    if total_vote == 0:
        return 0.0

    score = (max_vote / total_vote) * 100
    return round(score, 2)


def score_to_risk(score: float) -> str:
    """
    Standard risk level mapping across ConsensusIQ:
      CRITICAL: >= 85%  (extreme consensus)
      HIGH:     >= 70%  (strong consensus)
      MEDIUM:   >= 55%  (moderate consensus)
      LOW:      <  55%  (low consensus / split votes)
    """
    if score >= 85:
        return "CRITICAL"
    elif score >= 70:
        return "HIGH"
    elif score >= 55:
        return "MEDIUM"
    else:
        return "LOW"
