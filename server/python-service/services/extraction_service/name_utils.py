import re
from typing import Any


class NameUtils:
    def __init__(self):
        # Expanded title list (as requested)
        self.titles = [
            "mr", "mrs", "ms", "miss", "dr", "prof",
            "shri", "shree", "smt", "sri", "srimati",
            "kumari", "master", "mx"
        ]

        self.relative_indicators = [
            "s/o", "d/o", "w/o",
            "son of", "daughter of", "wife of",
            "father", "mother"
        ]

    # -------------------------
    # Internal Safety Helper
    # -------------------------
    def _coerce_to_string(self, name: Any) -> str:
        if not name:
            return ""

        if isinstance(name, str):
            return name

        if isinstance(name, dict):
            return name.get("value") or name.get("name") or ""

        return ""

    # -------------------------
    # Normalization
    # -------------------------
    def normalize_name_for_comparison(self, name: Any) -> str:
        name = self._coerce_to_string(name)
        if not name:
            return ""

        name = name.lower().strip()

        # remove titles
        for title in self.titles:
            name = re.sub(
                rf"\b{title}\.?\s+",
                "",
                name,
                flags=re.IGNORECASE
            )

        # remove relative indicators and everything after
        for indicator in self.relative_indicators:
            name = re.sub(
                rf"\b{indicator}\b.*",
                "",
                name,
                flags=re.IGNORECASE
            )

        # remove non-alphabetic chars except spaces
        name = re.sub(r"[^a-z\s]", " ", name)

        # normalize whitespace
        name = re.sub(r"\s+", " ", name).strip()

        return name

    # -------------------------
    # Similarity
    # -------------------------
    def enhanced_name_similarity(self, name1: Any, name2: Any) -> float:
        n1 = self.normalize_name_for_comparison(name1)
        n2 = self.normalize_name_for_comparison(name2)

        if not n1 or not n2:
            return 0.0

        if n1 == n2:
            return 1.0

        words1 = set(n1.split())
        words2 = set(n2.split())

        intersection = len(words1 & words2)
        union = len(words1 | words2)

        jaccard = intersection / union if union else 0.0
        overlap = intersection / min(len(words1), len(words2)) if min(len(words1), len(words2)) else 0.0

        compound_match, compound_score = self.check_compound_name_match(n1, n2)
        fuzzy_score = self.string_similarity(n1, n2)

        if compound_match:
            score = (compound_score * 0.5) + (overlap * 0.3) + (fuzzy_score * 0.2)
        else:
            score = (overlap * 0.4) + (jaccard * 0.3) + (fuzzy_score * 0.3)

        return round(min(score, 1.0), 3)

    def check_compound_name_match(self, name1: str, name2: str):
        no_space1 = name1.replace(" ", "")
        no_space2 = name2.replace(" ", "")

        if no_space1 == no_space2:
            return True, 1.0

        if no_space1 in no_space2 or no_space2 in no_space1:
            ratio = min(len(no_space1), len(no_space2)) / max(len(no_space1), len(no_space2))
            return True, ratio

        return False, 0.0

    def string_similarity(self, s1: str, s2: str) -> float:
        if s1 == s2:
            return 1.0

        len1, len2 = len(s1), len(s2)
        if len1 == 0 or len2 == 0:
            return 0.0

        matrix = [[0] * (len2 + 1) for _ in range(len1 + 1)]

        for i in range(len1 + 1):
            matrix[i][0] = i
        for j in range(len2 + 1):
            matrix[0][j] = j

        for i in range(1, len1 + 1):
            for j in range(1, len2 + 1):
                cost = 0 if s1[i - 1] == s2[j - 1] else 1
                matrix[i][j] = min(
                    matrix[i - 1][j] + 1,
                    matrix[i][j - 1] + 1,
                    matrix[i - 1][j - 1] + cost
                )

        distance = matrix[len1][len2]
        return round(1 - (distance / max(len1, len2)), 3)

    # -------------------------
    # Decision Helper
    # -------------------------
    def is_name_match(self, name1: Any, name2: Any, threshold: float = 0.7) -> bool:
        if not name1 or not name2:
            return False

        return self.enhanced_name_similarity(name1, name2) >= threshold
