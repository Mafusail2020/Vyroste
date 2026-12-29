"""Clean user-written rich text before it is shown to other people."""
import nh3

# What the TipTap editor produces (see frontend/src/lib/tiptap.ts), nothing more.
_TAGS = {
    "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s",
    "code", "pre", "blockquote", "ul", "ol", "li", "a", "img",
    "div", "table", "colgroup", "col", "thead", "tbody", "tr", "th", "td",
}
_ATTRIBUTES = {
    "a": {"href", "target"},
    "img": {"src", "alt", "title"},
    "ol": {"start"},
    "th": {"colspan", "rowspan"},
    "td": {"colspan", "rowspan"},
}


def clean_html(html: str | None) -> str | None:
    """Drop scripts, event handlers, styles and unsafe links; keep formatting."""
    if not html:
        return html
    return nh3.clean(
        html,
        tags=_TAGS,
        attributes=_ATTRIBUTES,
        allowed_classes={"div": {"tableWrapper"}},   # scrolls wide tables on phones
        url_schemes={"http", "https", "mailto", "tel"},
        link_rel="noopener noreferrer nofollow",
    )
