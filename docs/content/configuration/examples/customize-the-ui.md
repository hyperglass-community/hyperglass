---
description: Customise Hyperglass to fit your needs.
---


### Change the Title and Organization Name

[Docs](../config/index.md){ .md-button }

```yaml title="config.yaml"
site_title: Our super neat looking glass
org_name: Cool Company
```

### Change the Logo

[Docs](../config/web-ui.md#logo){ .md-button }

```yaml title="config.yaml" hl_lines="2 3 4"
web:
    logo:
        light: <path to logo image file to use in light mode>
        dark: <path to logo image file to use in dark mode>
```

### Change the Color Scheme

[Docs](../config/web-ui.md#theme){ .md-button }

```yaml title="config.yaml" hl_lines="3 4 5"
web:
    theme:
        colors:
            primary: "#d84b4b"
            secondary: "#118ab2"
```

### Add a Link to the Footer

[Docs](../config/web-ui.md#links){ .md-button }

```yaml title="config.yaml"
web:
    links:
        - title: PeeringDB
          url: https://www.peeringdb.com/asn/65000
          show_icon: true
          side: right
          order: 1
        - title: Our Website
          url: https://example.com
          show_icon: false
          side: left
          order: 0
```
