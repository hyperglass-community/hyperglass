## Add Your Own Command

Hyperglass includes several built-in [directives](../directives.md), and you can add your own. For example, you might add a command that shows the BGP summary from a device:


### 1. Create the Directive

```yaml title="directives.yaml"
show-bgp-summary:
    name: BGP Summary
    rules:
        - condition: null
          command: show bgp all summary
    field: null
```

### 2. Associate the Directive with the Device

```yaml title="devices.yaml" hl_lines="11 12"
devices:
    - name: Your Router
      address: 192.0.2.1
      platform: cisco_ios
      credential:
          username: <username>
          password: <password>
      attrs:
          source4: 192.0.2.1
          source6: 2001:db8::1
      directives:
          - show-bgp-summary
```


## Default Directives

By default, all built-in directives are _also_ enabled. If you wish to _only_ enable directives you specify, you can use `builtins: false` as a directive:

```yaml title="devices.yaml" hl_lines="9 10"
devices:
    - name: Your Router
      address: 192.0.2.1
      platform: cisco_ios
      credential:
          username: <username>
          password: <password>
      directives:
          - builtins: false
          - show-bgp-summary
```

In the above example, _only_ the `show-bgp-summary` directive will be enabled.

You can also selectively enable certain built-in directives:

```yaml title="devices.yaml" hl_lines="12"
devices:
    - name: Your Router
      address: 192.0.2.1
      platform: cisco_ios
      credential:
          username: <username>
          password: <password>
      attrs:
          source4: 192.0.2.1
          source6: 2001:db8::1
      directives:
          - builtins: [bgp_route, traceroute]
```

In the above example, _only_ the BGP Route and Traceroute built-in directives will be enabled.

## Change a Built-in Command

A custom directive can't use the id of a built-in directive, such as `__hyperglass_juniper_ping__`: hyperglass refuses to start and names the directive. To run a different command for a built-in query type, add a directive with a new id that doesn't start with `__` (devices ignore ids that do), add it to the device's `directives`, and leave the built-in out with `builtins: false` or a list of the built-ins to keep.
