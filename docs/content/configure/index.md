Once you have a basic configuration working, you can customise the Hyperglass interface, query policy, messages, and device behaviour from the configuration files.

## Configuration Files

| File Name    |                         Docs                          | Purpose                                                                    |
| :----------- | :---------------------------------------------------: | :------------------------------------------------------------------------- |
| `config`     |     [Config File Docs](config/index.md)     | Application-wide configuration such as logging, web UI customization, etc. |
| `devices`    |    [Devices File Docs](devices/index.md)    | Your devices and their associated configurations.                          |
| `directives` | [Directives File Docs](directives/index.md) | Custom directives (commands).                                              |

!!! info

    **File Extensions**
    All the examples in the docs are provided in [YAML](https://yaml.org/) format, but [TOML](https://toml.io/), JSON, and Python files are also supported.

### Using a Python File

When using a Python file for an Hyperglass configuration, use one of the following methods:

#### Define a Function Named `main`

```python title="Example: Using a Python function to define configuration parameters"
def main():
  return {
    "org_name": "Your Organization Name",
    "web": {
      "theme": {
        "colors": {
          "blue": "#0000ff",
        }
      }
    }
  }

# The main function can also be an async function.
async def main():
  config = await some_function_to_fetch_config()
  return config
```

#### Define a Dictionary Named `main`

```python title="Example: Using a Python dictionary to define configuration parameters"
main = {
    "org_name": "Your Organization Name",
    "web": {
      "theme": {
        "colors": {
          "blue": "#0000ff",
        }
      }
    }
  }
```

## Built-in Directives

Hyperglass ships with predefined [directives](directives/index.md) for the following [platforms](../reference/platforms.md):

--8<-- "docs/snippets/platforms-list.md"

Most built-in ping and traceroute directives set their source address from the following optional `attrs`. Without them, the commands run without the source option and the device selects the source address. See [device attributes](devices/index.md) for details and for the platforms and VRF forms that do not use them.

| Attribute | Value                                                     |
| :-------- | :-------------------------------------------------------- |
| `source4` | IPv4 address used to source Ping and Traceroute commands. |
| `source6` | IPv6 address used to source Ping and Traceroute commands. |

!!! warning

    Hyperglass does not start if a device is missing an attribute that a custom directive references.
