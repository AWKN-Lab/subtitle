from typing import Any

from .constants import DEFAULT_COLOR_HIGHLIGHT, DEFAULT_COLOR_WHITE


def generate_styled_text(
    text: str,
    keywords_str: str,
    font_size: int = 10,
    font_path: str = "",
    font_id: str = "",
) -> dict[str, Any]:
    if not keywords_str:
        return {
            "styles": [
                {
                    "fill": {"content": {"solid": {"color": DEFAULT_COLOR_WHITE}}},
                    "range": [0, len(text)],
                    "size": font_size,
                    "font": {"path": font_path, "id": font_id},
                }
            ],
            "text": text,
        }

    keywords = keywords_str.split("|")
    current_index = 0
    styles: list[dict[str, Any]] = []

    for keyword in keywords:
        if not keyword:
            continue
        keyword_index = text.find(keyword, current_index)
        if keyword_index == -1:
            continue

        if keyword_index > current_index:
            styles.append(
                {
                    "fill": {"content": {"solid": {"color": DEFAULT_COLOR_WHITE}}},
                    "range": [current_index, keyword_index],
                    "size": font_size,
                    "font": {"path": font_path, "id": font_id},
                }
            )

        styles.append(
            {
                "fill": {"content": {"solid": {"color": DEFAULT_COLOR_HIGHLIGHT}}},
                "range": [keyword_index, keyword_index + len(keyword)],
                "size": font_size,
                "font": {"path": font_path, "id": font_id},
                "useLetterColor": True,
            }
        )

        current_index = keyword_index + len(keyword)

    if current_index < len(text):
        styles.append(
            {
                "fill": {"content": {"solid": {"color": DEFAULT_COLOR_WHITE}}},
                "range": [current_index, len(text)],
                "size": font_size,
                "font": {"path": font_path, "id": font_id},
            }
        )

    return {"styles": styles, "text": text}
